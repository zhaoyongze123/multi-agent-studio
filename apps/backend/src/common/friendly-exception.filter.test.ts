import type { ArgumentsHost } from '@nestjs/common';
import { BadRequestException, HttpStatus, Logger } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  FriendlyExceptionFilter,
  INTERNAL_ERROR_MESSAGE,
  PAYLOAD_TOO_LARGE_MESSAGE,
} from './friendly-exception.filter.js';

function createHost() {
  const response = {
    headersSent: false,
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
    send: vi.fn(),
  };
  const request = { method: 'POST', url: '/api/conversations/conv_1/attachments' };
  const host = {
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => request,
    }),
  } as unknown as ArgumentsHost;
  return { host, response };
}

describe('FriendlyExceptionFilter', () => {
  it('maps body-parser payload too large error to friendly 413 message', () => {
    const filter = new FriendlyExceptionFilter();
    const { host, response } = createHost();
    const bodyParserError = Object.assign(new Error('request entity too large'), {
      type: 'entity.too.large',
      status: HttpStatus.PAYLOAD_TOO_LARGE,
    });

    filter.catch(bodyParserError, host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.PAYLOAD_TOO_LARGE);
    expect(response.json).toHaveBeenCalledWith({
      statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
      message: PAYLOAD_TOO_LARGE_MESSAGE,
    });
  });

  it('keeps existing business HttpException status and message', () => {
    const filter = new FriendlyExceptionFilter();
    const { host, response } = createHost();

    filter.catch(new BadRequestException('附件超过 10MB 上限，请压缩后重试'), host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: '附件超过 10MB 上限，请压缩后重试' }),
    );
  });

  it('hides unknown exception details and logs them server-side', () => {
    const errorSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const filter = new FriendlyExceptionFilter();
    const { host, response } = createHost();

    filter.catch(new Error('connect ECONNREFUSED 127.0.0.1:4100'), host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(response.json).toHaveBeenCalledWith({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: INTERNAL_ERROR_MESSAGE,
    });
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
