import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';

@Injectable()
export class DatabaseInitService implements OnModuleInit {
  private readonly logger = new Logger(DatabaseInitService.name);

  constructor(@InjectConnection() private readonly connection: Connection) {}

  async onModuleInit(): Promise<void> {
    const db = this.connection.db;
    if (!db) {
      return;
    }

    const existing = await db.listCollections().toArray();
    const existingNames = new Set(existing.map((c) => c.name));

    for (const model of Object.values(this.connection.models)) {
      const collectionName = model.collection.collectionName;
      if (!existingNames.has(collectionName)) {
        await model.createCollection();
        this.logger.log(`Created collection "${collectionName}"`);
      }
      await model.syncIndexes();
    }
  }
}
