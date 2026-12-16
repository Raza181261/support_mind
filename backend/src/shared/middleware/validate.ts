import { Request, Response, NextFunction } from "express";
import { ZodType, ZodError } from "zod";

function formatIssues(error: ZodError) {
  return error.issues.map((issue) => ({
    field: issue.path.join("."),
    message: issue.message,
  }));
}

export function validateBody(schema: ZodType) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res
        .status(400)
        .json({
          message: "Validation failed",
          errors: formatIssues(result.error),
        });
    }
    req.body = result.data;
    next();
  };
}

export function validateQuery(schema: ZodType) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      return res
        .status(400)
        .json({
          message: "Validation failed",
          errors: formatIssues(result.error),
        });
    }
    // Express 5 makes req.query read-only, so the cleaned values go in res.locals
    res.locals.query = result.data;
    next();
  };
}
