import type { RequestHandler } from "express";
import {
  getAdminLogins,
  getAdminOverview,
  getAdminTraffic,
  getAdminUsers,
} from "../services/admin.service";

export const adminOverviewController: RequestHandler = async (req, res, next) => {
  try {
    const range = typeof req.query.range === "string" ? req.query.range : undefined;
    const data = await getAdminOverview(range);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const adminTrafficController: RequestHandler = async (req, res, next) => {
  try {
    const range = typeof req.query.range === "string" ? req.query.range : undefined;
    const data = await getAdminTraffic(range);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const adminUsersController: RequestHandler = async (req, res, next) => {
  try {
    const search = typeof req.query.search === "string" ? req.query.search : undefined;
    const page =
      typeof req.query.page === "string" ? Number.parseInt(req.query.page, 10) : 1;
    const limit =
      typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : 25;

    const data = await getAdminUsers({
      search,
      page: Number.isFinite(page) ? page : 1,
      limit: Number.isFinite(limit) ? limit : 25,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const adminLoginsController: RequestHandler = async (req, res, next) => {
  try {
    const limit =
      typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : 50;
    const data = await getAdminLogins(Number.isFinite(limit) ? limit : 50);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};
