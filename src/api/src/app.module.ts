import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { AuthModule } from "./modules/auth/auth.module.js";
import { UsersModule } from "./modules/users/users.module.js";
import { ServiceAccountsModule } from "./modules/service-accounts/service-accounts.module.js";
import { SubscriptionsModule } from "./modules/subscriptions/subscriptions.module.js";
import { BotsModule } from "./modules/bots/bots.module.js";
import { ProfilesModule } from "./modules/profiles/profiles.module.js";
import { TokensModule } from "./modules/tokens/tokens.module.js";
import { SettingsModule } from "./modules/settings/settings.module.js";
import { SystemModule } from "./modules/system/system.module.js";
import { LicensesModule } from "./modules/licenses/licenses.module.js";
import { ApiAuthModule } from "./modules/auth/api-auth.module.js";
import { ApiRuntimeModule } from "./runtime/api-runtime.module.js";
import { ApiAuthGuard } from "./common/guards/api-auth.guard.js";
import { AccessControlModule } from "./common/guards/access-control.module.js";

@Module({
  imports: [
    ApiRuntimeModule,
    ApiAuthModule,
    AuthModule,
    AccessControlModule,
    UsersModule,
    ServiceAccountsModule,
    SubscriptionsModule,
    BotsModule,
    ProfilesModule,
    TokensModule,
    SettingsModule,
    SystemModule,
    LicensesModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ApiAuthGuard,
    },
  ],
})
export class AppModule {}
