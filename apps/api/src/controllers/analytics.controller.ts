import type { RequestHandler } from "express";
import {
  exportAnalyticsCsv,
  getAnalyticsOverview,
  getAnalyticsRankings,
  recordTrackedClick,
} from "../services/analytics.service";
import { getCommissionAnalytics } from "../services/commission.service";

export const redirectTrackedLinkController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const shortCode = String(req.params.shortCode || "").trim();
    if (!shortCode) {
      res.status(404).send("Link not found");
      return;
    }

    const destination = await recordTrackedClick(
      shortCode,
      req.get("user-agent"),
      req.get("referer")
    );

    if (!destination) {
      res.status(404).send("Link not found");
      return;
    }

    res.redirect(302, destination);
  } catch (err) {
    next(err);
  }
};

export const getAnalyticsOverviewController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const range = typeof req.query.range === "string" ? req.query.range : "30d";
    const data = await getAnalyticsOverview(req.user!.id, range);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const getAnalyticsRankingsController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const range = typeof req.query.range === "string" ? req.query.range : "30d";
    const data = await getAnalyticsRankings(req.user!.id, range);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const exportAnalyticsCsvController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const range = typeof req.query.range === "string" ? req.query.range : "30d";
    const csv = await exportAnalyticsCsv(req.user!.id, range);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="replyza-analytics-${range}.csv"`
    );
    res.status(200).send(csv);
  } catch (err) {
    next(err);
  }
};

export const getCommissionAnalyticsController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const range = typeof req.query.range === "string" ? req.query.range : "30d";
    const data = await getCommissionAnalytics(req.user!.id, range);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
};
