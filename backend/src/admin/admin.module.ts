import { Module } from '@nestjs/common';
import { MeModule } from '../me/me.module';
import { AccountsService } from './accounts.service';
import { AdminController } from './admin.controller';
import { InboxService } from './inbox.service';
import { MessagesService } from './messages.service';

@Module({ imports: [MeModule], controllers: [AdminController], providers: [AccountsService, MessagesService, InboxService] })
export class AdminModule {}
