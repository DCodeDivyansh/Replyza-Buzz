import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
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
router.post("/", createProductController);
router.post("/import-metadata", importMetadataController);
router.post("/import-url", importProductUrlController);
router.post("/bulk", bulkImportProductsController);
router.post("/bulk-import", bulkImportOrderedController);
router.get("/:id", getProductController);
router.patch("/:id", updateProductController);
router.patch("/:id/swap-link", swapProductLinkController);
router.post("/:id/check-link", checkProductLinkController);
router.post("/:id/sync-now", syncProductNowController);
router.post("/:id/duplicate", duplicateProductController);
router.delete("/:id", deleteProductController);

export default router;
