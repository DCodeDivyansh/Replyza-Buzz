export {};

declare global {
  namespace Express {
    interface Request {
      rawBody?: Buffer;

      user?: {
        id: string;
        familyId: string;
      };

      workspace?: {
        ownerUserId: string;
        role: "OWNER" | "ADMIN" | "HELPER" | "VIEWER";
      };

      apiKeyAuth?: {
        workspaceOwnerId: string;
        apiKeyId: string;
        scopes: string[];
      };
    }
  }
}
