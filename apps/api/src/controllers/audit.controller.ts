import type { RequestHandler } from "express";
import { exportAuditLogsCsv, listAuditLogs } from "../services/audit.service";
import { getWorkspaceOwnerId } from "../middleware/rbac.middleware";

export const listAuditLogsController: RequestHandler = async (req, res, next) => {
  try {
    const action = typeof req.query.action === "string" ? req.query.action : undefined;
    const entityType =
      typeof req.query.entityType === "string" ? req.query.entityType : undefined;
    const actorUserId =
      typeof req.query.actorUserId === "string" ? req.query.actorUserId : undefined;
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor : undefined;
    const limit =
      typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : 30;

    const data = await listAuditLogs(getWorkspaceOwnerId(req), {
      action,
      entityType,
      actorUserId,
      cursor,
      limit: Number.isFinite(limit) ? limit : 30,
    });
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const exportAuditLogsCsvController: RequestHandler = async (req, res, next) => {
  try {
    const action = typeof req.query.action === "string" ? req.query.action : undefined;
    const entityType =
      typeof req.query.entityType === "string" ? req.query.entityType : undefined;

    const csv = await exportAuditLogsCsv(getWorkspaceOwnerId(req), {
      action,
      entityType,
    });

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="replyza-audit-logs.csv"'
    );
    res.status(200).send(csv);
  } catch (err) {
    next(err);
  }
};
