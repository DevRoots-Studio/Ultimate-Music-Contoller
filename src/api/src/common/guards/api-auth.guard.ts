import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator.js";
import { ApiAuthService } from "../../modules/auth/api-auth.service.js";

@Injectable()
export class ApiAuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector)
    private readonly reflector: Reflector,
    @Inject(ApiAuthService)
    private readonly authService: ApiAuthService,
  ) {}

  async canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{
      actor?: Awaited<ReturnType<ApiAuthService["authenticateRequest"]>>;
    }>();
    request.actor = await this.authService.authenticateRequest(request as any);
    return true;
  }
}
