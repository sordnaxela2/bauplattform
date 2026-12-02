export class AppError extends Error {
  constructor(message: string, public code: "unauthorized" | "forbidden" | "not_found" | "invalid" | "conflict" = "invalid") {
    super(message);
  }
}
export const forbidden = (msg = "Keine Berechtigung für diese Aktion.") => new AppError(msg, "forbidden");
export const notFound = (msg = "Nicht gefunden.") => new AppError(msg, "not_found");
export const invalid = (msg: string) => new AppError(msg, "invalid");
