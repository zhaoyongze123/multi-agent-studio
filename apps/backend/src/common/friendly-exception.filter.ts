import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

export const PAYLOAD_TOO_LARGE_MESSAGE = '请求内容过大，请压缩附件后重试';
export const INTERNAL_ERROR_MESSAGE = '服务暂时不可用，请稍后重试';

interface BodyParserLikeError {
  status?: number;
  statusCode?: number;
  type?: string;
  message?: string;
}

/**
 * 全局异常出口：把底层技术错误统一映射为用户可理解的中文提示。
 * - body-parser 的 413（请求体过大）不是 HttpException，单独识别并映射；
 * - 已有 HttpException（业务校验失败等）保持原响应，不重复包装；
 * - 未识别异常只把堆栈写入服务端日志，对外返回统一 500 文案，避免泄露内部细节。
 */
@Catch()
export class FriendlyExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(FriendlyExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<{ method?: string; url?: string }>();
    if (response.headersSent) return;

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      if (status === HttpStatus.PAYLOAD_TOO_LARGE) {
        response.status(status).json({
          statusCode: status,
          message: PAYLOAD_TOO_LARGE_MESSAGE,
        });
        return;
      }
      const payload = exception.getResponse();
      if (typeof payload === 'string') {
        response.status(status).send(payload);
      } else {
        response.status(status).json(payload);
      }
      return;
    }

    const error = (exception ?? {}) as BodyParserLikeError;
    const status = error.status ?? error.statusCode;
    if (status === HttpStatus.PAYLOAD_TOO_LARGE || error.type === 'entity.too.large') {
      response.status(HttpStatus.PAYLOAD_TOO_LARGE).json({
        statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
        message: PAYLOAD_TOO_LARGE_MESSAGE,
      });
      return;
    }

    this.logger.error(
      `Unhandled exception on ${request?.method ?? '?'} ${request?.url ?? '?'}`,
      exception instanceof Error
        ? (exception.stack ?? exception.message)
        : String(exception),
    );
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: INTERNAL_ERROR_MESSAGE,
    });
  }
}
