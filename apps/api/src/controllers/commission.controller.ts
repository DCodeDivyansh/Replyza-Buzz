import type { RequestHandler } from "express";
import { z } from "zod";
import {
  createManualCommission,
  importCommissionsFromCsv,
} from "../services/commission.service";

const importCsvSchema = z.object({
  csvText: z.string().min(1).max(200_000).optional(),
  defaultNetwork: z
    .enum(["EARNKARO", "MEESHO", "CUELINKS", "OTHER", "NONE"])
    .default("CUELINKS"),
  rows: z
    .array(
      z.object({
        affiliateNetwork: z
          .enum(["EARNKARO", "MEESHO", "CUELINKS", "OTHER", "NONE"])
          .optional(),
        externalOrderId: z.string().nullable().optional(),
        amount: z.number().min(0),
        currency: z.string().max(10).optional(),
        status: z.enum(["PENDING", "CONFIRMED", "CANCELLED"]).optional(),
        earnedAt: z.string().optional(),
        productHint: z.string().nullable().optional(),
        productId: z.string().uuid().nullable().optional(),
        automationId: z.string().uuid().nullable().optional(),
      })
    )
    .optional(),
});

const manualCommissionSchema = z.object({
  affiliateNetwork: z
    .enum(["EARNKARO", "MEESHO", "CUELINKS", "OTHER", "NONE"])
    .default("CUELINKS"),
  productId: z.string().uuid().nullable().optional(),
  automationId: z.string().uuid().nullable().optional(),
  externalOrderId: z.string().max(120).nullable().optional(),
  amount: z.number().min(0),
  currency: z.string().max(10).default("INR"),
  status: z.enum(["PENDING", "CONFIRMED", "CANCELLED"]).default("CONFIRMED"),
  earnedAt: z.string().optional(),
});

export const importCommissionsCsvController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const parsed = importCsvSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: "Invalid commission import payload",
        errors: parsed.error.flatten(),
      });
      return;
    }

    const result = await importCommissionsFromCsv(req.user!.id, parsed.data);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const createManualCommissionController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const parsed = manualCommissionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: "Invalid manual commission payload",
        errors: parsed.error.flatten(),
      });
      return;
    }

    const entry = await createManualCommission(req.user!.id, parsed.data);
    res.status(201).json({ success: true, data: entry });
  } catch (err) {
    next(err);
  }
};
