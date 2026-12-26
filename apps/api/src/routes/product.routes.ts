import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
import { requirePermission } from "../middleware/rbac.middleware";
import {
  bulkImportOrderedController,
  bulkImportProductsController,
  checkProductLinkController,
  createProductController,
  deleteProductController,
  duplicateProductController,
  getLinkHealthAlertsController,
  getProductController,
  importMetadataController,
  importProductUrlController,
  listProductsController,
  swapProductLinkController,
  syncProductNowController,
  updateProductController,
} from "../controllers/product.controller";

const router = Router();

router.use(authenticate);

router.get("/", listProductsController);
router.get("/link-alerts", getLinkHealthAlertsController);
router.post("/", requirePermission("products:write_links"), createProductController);
router.post("/import-metadata", importMetadataController);
router.post("/import-url", importProductUrlController);
router.post("/bulk", requirePermission("products:write_links"), bulkImportProductsController);
router.post("/bulk-import", requirePermission("products:write_links"), bulkImportOrderedController);
router.get("/:id", getProductController);
router.patch("/:id", requirePermission("products:write_links"), updateProductController);
router.patch("/:id/swap-link", requirePermission("products:write_links"), swapProductLinkController);
router.post("/:id/check-link", requirePermission("products:write_links"), checkProductLinkController);
router.post("/:id/sync-now", requirePermission("products:write_links"), syncProductNowController);
router.post("/:id/duplicate", requirePermission("products:write_links"), duplicateProductController);
router.delete("/:id", requirePermission("products:write_links"), deleteProductController);

export default router;
