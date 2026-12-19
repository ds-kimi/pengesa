import { type ArgumentsHost, Catch } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { isBlockedError, pengesaErrors } from 'pengesa/express';

const answerBlock = pengesaErrors();

/**
 * Nest catches a handler's errors before Express's error middleware could
 * see them, so the block is handled here: the sink has already answered
 * 403, and without this filter Nest would log the block as an unhandled
 * error. Every other error goes to Nest's own handling.
 */
@Catch()
export class PengesaFilter extends BaseExceptionFilter {
  override catch(error: unknown, host: ArgumentsHost): void {
    if (!isBlockedError(error)) {
      super.catch(error, host);
      return;
    }
    const http = host.switchToHttp();
    answerBlock(error, http.getRequest(), http.getResponse(), (next) => {
      super.catch(next, host);
    });
  }
}
