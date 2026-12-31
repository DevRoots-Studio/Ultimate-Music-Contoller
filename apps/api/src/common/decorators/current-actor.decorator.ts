import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import type { ApiActor } from "../guards/access-control.service.js";

export const CurrentActor = createParamDecorator(
  (_data: unknown, context: ExecutionContext): ApiActor | undefined => {
    const request = context.switchToHttp().getRequest<{ actor?: ApiActor }>();
    return request.actor;
  },
);
