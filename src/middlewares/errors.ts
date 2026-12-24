import type { FastifyError, FastifyReply, FastifyRequest } from "fastify";
import { passwordRule } from "../modules/auth/auth.schemas.js";
export class Problem extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export const unauthorized = () =>
  new Problem(401, "UNAUTHORIZED", "Valid credentials required");
export function handleError(
  e: FastifyError,
  req: FastifyRequest,
  reply: FastifyReply,
) {
  let status = 500,
    code = "INTERNAL_ERROR",
    message = "Request failed";
  if (e instanceof Problem) {
    status = e.status;
    code = e.code;
    message = e.message;
  } else if (e.validation) {
    status = e.validationContext === "headers" ? 400 : 422;
    code = "INVALID_INPUT";
    const issue = e.validation[0];
    message = [e.validationContext, issue.instancePath, issue.message]
      .filter(Boolean)
      .join(" ");
    if (
      issue.instancePath === "/password" &&
      req.routeOptions.url === "/v1/auth/register"
    ) {
      message = "Invalid password. " + passwordRule;
    }
  } else if (e.statusCode && e.statusCode >= 400 && e.statusCode < 500) {
    status = e.statusCode;
    const messages: Record<number, string> = {
      400: "Malformed request",
      413: "Request too large",
      415: "Expected application/json",
      429: "Too many requests",
    };
    message = messages[status] || "Invalid request";
    code = status === 429 ? "RATE_LIMITED" : "BAD_REQUEST";
  } else if (
    /^(08|53|57P|ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|57014)/.test(e.code) ||
    /connection (terminated|timeout)|timeout exceeded/.test(e.message)
  ) {
    status = 503;
    code = "STORAGE_UNAVAILABLE";
    message = "Service temporarily unavailable";
  }
  if (status >= 500)
    req.log.error({ requestId: req.id, code }, "Request failed");
  if (status === 401) reply.header("www-authenticate", "Bearer");
  return reply
    .code(status)
    .send({ error: { code, message, requestId: req.id } });
}
