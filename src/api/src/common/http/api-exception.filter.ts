import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from "@nestjs/common";

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const context = host.switchToHttp();
    const response = context.getResponse();
    const request = context.getRequest<{ originalUrl?: string; url?: string }>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const payload =
      exception instanceof HttpException
        ? exception.getResponse()
        : { message: "Internal server error" };
    const normalized =
      typeof payload === "string" ? { message: payload } : (payload as Record<string, unknown>);

    response.status(status).json({
      statusCode: status,
      path: request.originalUrl || request.url || "",
      timestamp: new Date().toISOString(),
      ...normalized,
    });
  }
}
