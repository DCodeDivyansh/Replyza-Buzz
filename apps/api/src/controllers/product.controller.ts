import type { RequestHandler } from "express";
import { isValidUuid } from "../utils/uuid";
import { getWorkspaceOwnerId, getWorkspaceRole } from "../middleware/rbac.middleware";
import { recordAuditLog } from "../services/audit.service";
import {
  bulkImportOrderedSchema,
  bulkImportProductsSchema,
  createProductSchema,
  importMetadataSchema,
  importUrlSchema,
  swapProductLinkSchema,
  updateProductSchema,
} from "../validators/product.validator";
import {
  bulkImportOrdered,
  bulkImportProducts,
  createProduct,
  deleteProduct,
  duplicateProduct,
  extractUrlMetadata,
  getProductById,
  importProductFromUrl,
  listProducts,
  ProductError,
  updateProduct,
} from "../services/product.service";
import {
  getLinkHealthAlerts,
  swapProductLink,
  verifyAndPersistProductLink,
} from "../services/link-health.service";
import { syncProductPriceAndStock } from "../services/product-sync.service";

const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function handleProductError(res: Parameters<RequestHandler>[1], err: unknown, next: Parameters<RequestHandler>[2]) {
  if (err instanceof ProductError) {
    res.status(err.statusCode).json({
      success: false,
      message: err.message,
    });
    return;
  }
  next(err);
}

export const listProductsController: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const products = await listProducts(userId, {
      search: typeof req.query.search === "string" ? req.query.search : undefined,
      category: typeof req.query.category === "string" ? req.query.category : undefined,
      brand: typeof req.query.brand === "string" ? req.query.brand : undefined,
      status:
        req.query.status === "ACTIVE" || req.query.status === "ARCHIVED"
          ? req.query.status
          : undefined,
    });

    res.status(200).json({ success: true, data: products });
  } catch (err) {
    handleProductError(res, err, next);
  }
};

export const getProductController: RequestHandler = async (req, res, next) => {
  try {
    const id = req.params.id as string;
    if (!uuidRegex.test(id)) {
      res.status(400).json({ success: false, message: "Invalid product ID" });
      return;
    }
    const product = await getProductById(req.user!.id, id);
    res.status(200).json({ success: true, data: product });
  } catch (err) {
    handleProductError(res, err, next);
  }
};

export const createProductController: RequestHandler = async (req, res, next) => {
  try {
    const parsed = createProductSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid product input",
        errors: parsed.error.issues,
      });
      return;
    }
    const product = await createProduct(req.user!.id, parsed.data);
    recordAuditLog({
      workspaceOwnerId: getWorkspaceOwnerId(req),
      actorUserId: req.user!.id,
      actorRole: getWorkspaceRole(req),
      action: "PRODUCT_CREATED",
      entityType: "AffiliateProduct",
      entityId: product.id,
      metadata: { name: product.name },
      ipAddress: req.ip,
    });
    res.status(201).json({ success: true, data: product });
  } catch (err) {
    handleProductError(res, err, next);
  }
};

export const updateProductController: RequestHandler = async (req, res, next) => {
  try {
    const id = req.params.id as string;
    if (!uuidRegex.test(id)) {
      res.status(400).json({ success: false, message: "Invalid product ID" });
      return;
    }
    const parsed = updateProductSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid product update",
        errors: parsed.error.issues,
      });
      return;
    }
    const product = await updateProduct(req.user!.id, id, parsed.data);
    recordAuditLog({
      workspaceOwnerId: getWorkspaceOwnerId(req),
      actorUserId: req.user!.id,
      actorRole: getWorkspaceRole(req),
      action: "PRODUCT_UPDATED",
      entityType: "AffiliateProduct",
      entityId: product.id,
      metadata: { name: product.name },
      ipAddress: req.ip,
    });
    res.status(200).json({ success: true, data: product });
  } catch (err) {
    handleProductError(res, err, next);
  }
};

export const duplicateProductController: RequestHandler = async (req, res, next) => {
  try {
    const id = req.params.id as string;
    if (!uuidRegex.test(id)) {
      res.status(400).json({ success: false, message: "Invalid product ID" });
      return;
    }
    const product = await duplicateProduct(req.user!.id, id);
    recordAuditLog({
      workspaceOwnerId: getWorkspaceOwnerId(req),
      actorUserId: req.user!.id,
      actorRole: getWorkspaceRole(req),
      action: "PRODUCT_DUPLICATED",
      entityType: "AffiliateProduct",
      entityId: product.id,
      metadata: { name: product.name },
      ipAddress: req.ip,
    });
    res.status(201).json({ success: true, data: product });
  } catch (err) {
    handleProductError(res, err, next);
  }
};

export const deleteProductController: RequestHandler = async (req, res, next) => {
  try {
    const id = req.params.id as string;
    if (!uuidRegex.test(id)) {
      res.status(400).json({ success: false, message: "Invalid product ID" });
      return;
    }
    await deleteProduct(req.user!.id, id);
    recordAuditLog({
      workspaceOwnerId: getWorkspaceOwnerId(req),
      actorUserId: req.user!.id,
      actorRole: getWorkspaceRole(req),
      action: "PRODUCT_DELETED",
      entityType: "AffiliateProduct",
      entityId: id,
      ipAddress: req.ip,
    });
    res.status(200).json({ success: true, message: "Product deleted" });
  } catch (err) {
    handleProductError(res, err, next);
  }
};

export const importMetadataController: RequestHandler = async (req, res, next) => {
  try {
    const parsed = importMetadataSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid URL",
      });
      return;
    }
    const metadata = await extractUrlMetadata(parsed.data.url);
    res.status(200).json({ success: true, data: metadata });
  } catch (err) {
    handleProductError(res, err, next);
  }
};

export const bulkImportProductsController: RequestHandler = async (req, res, next) => {
  try {
    const parsed = bulkImportProductsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid bulk import input",
        errors: parsed.error.issues,
      });
      return;
    }
    const created = await bulkImportProducts(req.user!.id, parsed.data);
    recordAuditLog({
      workspaceOwnerId: getWorkspaceOwnerId(req),
      actorUserId: req.user!.id,
      actorRole: getWorkspaceRole(req),
      action: "PRODUCT_BULK_IMPORTED",
      entityType: "AffiliateProduct",
      metadata: { count: created.length },
      ipAddress: req.ip,
    });
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    handleProductError(res, err, next);
  }
};

export const importProductUrlController: RequestHandler = async (req, res, next) => {
  try {
    const parsed = importUrlSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid URL",
      });
      return;
    }
    const result = await importProductFromUrl(parsed.data.url);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    handleProductError(res, err, next);
  }
};

export const bulkImportOrderedController: RequestHandler = async (req, res, next) => {
  try {
    const parsed = bulkImportOrderedSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid bulk import payload",
        errors: parsed.error.issues,
      });
      return;
    }
    const result = await bulkImportOrdered(req.user!.id, parsed.data.items);
    recordAuditLog({
      workspaceOwnerId: getWorkspaceOwnerId(req),
      actorUserId: req.user!.id,
      actorRole: getWorkspaceRole(req),
      action: "PRODUCT_BULK_IMPORTED",
      entityType: "AffiliateProduct",
      metadata: {
        createdCount: result.created.length,
        failedCount: result.failed.length,
      },
      ipAddress: req.ip,
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    handleProductError(res, err, next);
  }
};

export const swapProductLinkController: RequestHandler = async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid product ID" });
      return;
    }
    const parsed = swapProductLinkSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid affiliate URL",
      });
      return;
    }
    const updated = await swapProductLink(
      getWorkspaceOwnerId(req),
      req.params.id as string,
      parsed.data.affiliateUrl
    );
    recordAuditLog({
      workspaceOwnerId: getWorkspaceOwnerId(req),
      actorUserId: req.user!.id,
      actorRole: getWorkspaceRole(req),
      action: "PRODUCT_LINK_SWAPPED",
      entityType: "AffiliateProduct",
      entityId: updated.id,
      metadata: { name: updated.name, affiliateUrl: updated.affiliateUrl },
      ipAddress: req.ip,
    });
    res.status(200).json({ success: true, data: updated });
  } catch (err) {
    handleProductError(res, err, next);
  }
};

export const checkProductLinkController: RequestHandler = async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid product ID" });
      return;
    }
    const updated = await verifyAndPersistProductLink(
      req.params.id as string,
      req.user!.id
    );
    res.status(200).json({ success: true, data: updated });
  } catch (err) {
    handleProductError(res, err, next);
  }
};

export const getLinkHealthAlertsController: RequestHandler = async (req, res, next) => {
  try {
    const alerts = await getLinkHealthAlerts(req.user!.id);
    res.status(200).json({ success: true, data: alerts });
  } catch (err) {
    handleProductError(res, err, next);
  }
};

export const syncProductNowController: RequestHandler = async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid product ID" });
      return;
    }
    const updated = await syncProductPriceAndStock(
      req.params.id as string,
      req.user!.id
    );
    res.status(200).json({ success: true, data: updated });
  } catch (err) {
    handleProductError(res, err, next);
  }
};
