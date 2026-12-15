import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { CreateToolDto } from './dto/create-tool.dto';
import { UpdateToolDto } from './dto/update-tool.dto';
import { Tool, ToolDocument } from './schemas/tool.schema';
import { DEFAULT_TOOLS } from './seed/default-tools';

@Injectable()
export class ToolsService implements OnModuleInit {
  private readonly logger = new Logger(ToolsService.name);

  constructor(
    @InjectModel(Tool.name) private readonly toolModel: Model<ToolDocument>,
    private readonly configService: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    const shouldSeed = this.configService.get<boolean>('seedDefaultTools');
    if (shouldSeed) {
      await this.seedDefaultToolsIfEmpty();
    }
  }

  async seedDefaultToolsIfEmpty(): Promise<{ seeded: number }> {
    const count = await this.toolModel.countDocuments().exec();
    if (count > 0) {
      return { seeded: 0 };
    }
    const inserted = await this.toolModel.insertMany(
      DEFAULT_TOOLS.map((tool) => ({
        ...tool,
        isActive: true,
      })),
    );
    this.logger.log(`Seeded ${inserted.length} default mechanical tools.`);
    return { seeded: inserted.length };
  }

  async create(dto: CreateToolDto): Promise<ToolDocument> {
    const trimmedName = dto.name.trim();
    const existing = await this.toolModel
      .findOne({
        name: { $regex: `^${this.escapeRegex(trimmedName)}$`, $options: 'i' },
      })
      .exec();
    if (existing) {
      throw new ConflictException(`Tool "${trimmedName}" already exists`);
    }

    return this.toolModel.create({
      ...dto,
      name: trimmedName,
      category: dto.category?.trim() || 'General',
    });
  }

  async findAll(search?: string, activeOnly?: boolean): Promise<ToolDocument[]> {
    const filter: Record<string, unknown> = {};
    if (activeOnly) {
      filter.isActive = true;
    }
    if (search && search.trim()) {
      const escaped = this.escapeRegex(search.trim());
      filter.$or = [
        { name: { $regex: escaped, $options: 'i' } },
        { category: { $regex: escaped, $options: 'i' } },
      ];
    }
    return this.toolModel.find(filter).sort({ name: 1 }).exec();
  }

  async findOne(id: string): Promise<ToolDocument> {
    const tool = await this.toolModel.findById(id).exec();
    if (!tool) {
      throw new NotFoundException(`Tool not found`);
    }
    return tool;
  }

  async update(id: string, dto: UpdateToolDto): Promise<ToolDocument> {
    const tool = await this.findOne(id);

    if (dto.name !== undefined) {
      const trimmedName = dto.name.trim();
      const duplicate = await this.toolModel
        .findOne({
          _id: { $ne: id },
          name: { $regex: `^${this.escapeRegex(trimmedName)}$`, $options: 'i' },
        })
        .exec();
      if (duplicate) {
        throw new ConflictException(`Tool "${trimmedName}" already exists`);
      }
      tool.name = trimmedName;
    }

    if (dto.category !== undefined) {
      tool.category = dto.category.trim() || 'General';
    }
    if (dto.dailyRate !== undefined) {
      tool.dailyRate = dto.dailyRate;
    }
    if (dto.description !== undefined) {
      tool.description = dto.description.trim();
    }
    if (dto.isActive !== undefined) {
      tool.isActive = dto.isActive;
    }

    return tool.save();
  }

  async remove(id: string): Promise<{ deleted: boolean }> {
    await this.findOne(id);
    await this.toolModel.findByIdAndDelete(id).exec();
    return { deleted: true };
  }

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
