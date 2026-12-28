import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'crypto';
import { Model } from 'mongoose';
import { promisify } from 'util';
import { LoginDto } from './dto/login.dto';
import { SignUpDto } from './dto/signup.dto';
import { User, UserDocument } from './schemas/user.schema';

const scrypt = promisify(scryptCallback);

export interface AuthPayload {
  sub: string;
  username: string;
  fullName: string;
}

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly jwtService: JwtService,
  ) {}

  async signUp(dto: SignUpDto) {
    if (dto.pin !== dto.confirmPin) {
      throw new BadRequestException('PIN and Confirm PIN do not match');
    }

    const normalizedUsername = dto.username.trim().toLowerCase();
    const existing = await this.userModel
      .findOne({ username: normalizedUsername })
      .exec();
    if (existing) {
      throw new ConflictException(`Username "${normalizedUsername}" is already taken`);
    }

    const pinHash = await this.hashPin(dto.pin);
    const user = await this.userModel.create({
      fullName: dto.fullName.trim(),
      username: normalizedUsername,
      pinHash,
    });

    return this.buildAuthResponse(user);
  }

  async login(dto: LoginDto) {
    const normalizedUsername = dto.username.trim().toLowerCase();
    const user = await this.userModel
      .findOne({ username: normalizedUsername })
      .exec();

    if (!user) {
      throw new UnauthorizedException('Invalid username or PIN');
    }

    const valid = await this.verifyPin(dto.pin, user.pinHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid username or PIN');
    }

    return this.buildAuthResponse(user);
  }

  async getProfile(userId: string) {
    const user = await this.userModel.findById(userId).exec();
    if (!user) {
      throw new UnauthorizedException('User session is no longer valid');
    }
    return {
      id: user._id.toString(),
      fullName: user.fullName,
      username: user.username,
    };
  }

  private async buildAuthResponse(user: UserDocument) {
    const payload: AuthPayload = {
      sub: user._id.toString(),
      username: user.username,
      fullName: user.fullName,
    };
    const accessToken = await this.jwtService.signAsync(payload);
    return {
      accessToken,
      user: {
        id: user._id.toString(),
        fullName: user.fullName,
        username: user.username,
      },
    };
  }

  private async hashPin(pin: string): Promise<string> {
    const salt = randomBytes(16).toString('hex');
    const derived = (await scrypt(pin, salt, 64)) as Buffer;
    return `${salt}:${derived.toString('hex')}`;
  }

  private async verifyPin(pin: string, stored: string): Promise<boolean> {
    const [salt, hexHash] = stored.split(':');
    if (!salt || !hexHash) return false;
    const expected = Buffer.from(hexHash, 'hex');
    const derived = (await scrypt(pin, salt, 64)) as Buffer;
    if (expected.length !== derived.length) return false;
    return timingSafeEqual(expected, derived);
  }
}
