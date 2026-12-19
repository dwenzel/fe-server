/**
 * Items API Middleware
 *
 * Items written here are independent: stored without a place, referenced from slots with { "ref": id }.
 * Items embedded in a page or item are written with their holder and answer direct writes with 409.
 */
import { Router } from 'express';
import { validateApiKey } from './auth.js';
import { validateIdMatch } from './validation.js';

class ItemsMiddleware {
  /**
   * @param {Object} logger
   * @param {import('../services/content/content-store.js').ContentStore} contentStore
   */
  constructor(logger, contentStore) {
    this.router = Router();
    this.logger = logger;
    this.contentStore = contentStore;
    this.setupRoutes();
  }

  /**
   * Setup API routes
   */
  setupRoutes() {
    // Apply API key validation to all routes
    this.router.use(validateApiKey);

    this.router.post('/', this.createItem.bind(this));
    this.router.put('/:id', validateIdMatch, this.updateItem.bind(this));
    this.router.delete('/:id', this.deleteItem.bind(this));
    this.router.get('/:id', this.handleGetItem.bind(this));
    this.router.get('/', this.getAllItems.bind(this));
  }

  /**
   * Answers a write to an embedded item.
   */
  conflict(res, id, holder) {
    this.logger.warn(`Item ${id} is embedded in ${holder.kind} ${holder.id}`);
    return res.status(409).json({
      error: `Item ${id} is embedded in ${holder.kind} ${holder.id}; write or remove it with that ${holder.kind}`,
      holder
    });
  }

  /**
   * Validates and stores an independent item. Returns false if a response has been sent.
   */
  writeItem(req, res) {
    const result = this.contentStore.prepareIndependentItem(req.body);
    if (result.conflict) {
      this.conflict(res, req.body.id, result.conflict.holder);
      return false;
    }
    if (result.violations.length) {
      this.logger.warn(`Invalid item ${req.body && req.body.id}: ${result.violations.map(v => `${v.location} ${v.message}`).join('; ')}`);
      res.status(400).json({ error: 'Invalid item', violations: result.violations });
      return false;
    }
    this.contentStore.applyIndependentItem(result.plan);
    return true;
  }

  /**
   * Get all items
   */
  getAllItems(req, res) {
    res.status(200).json(this.listItems());
  }

  /**
   * Get a specific item
   */
  handleGetItem(req, res) {
    const item = this.getItem(req.params.id);
    if (!item) {
      this.logger.warn(`Item not found with ID: ${req.params.id}`);
      return res.status(404).json({ error: 'Item not found' });
    }
    res.status(200).json(item);
  }

  /**
   * Handle item creation
   */
  createItem(req, res) {
    if (!this.writeItem(req, res)) {
      return;
    }
    this.logger.info(`Created item with ID: ${req.body.id}`);
    res.status(201).json({ success: true, id: req.body.id });
  }

  /**
   * Handle item update
   */
  updateItem(req, res) {
    const id = req.params.id;
    const holder = this.contentStore.holderOf(id);
    if (holder) {
      return this.conflict(res, id, holder);
    }
    if (!this.contentStore.hasItem(id)) {
      this.logger.warn(`Item not found with ID: ${id}`);
      return res.status(404).json({ error: 'Item not found' });
    }
    if (!this.writeItem(req, res)) {
      return;
    }
    this.logger.info(`Updated item with ID: ${id}`);
    res.status(200).json({ success: true });
  }

  /**
   * Handle item deletion: removes the item, its embedded items and every reference to it.
   */
  deleteItem(req, res) {
    const id = req.params.id;
    const result = this.contentStore.removeIndependentItem(id);
    if (result.conflict) {
      return this.conflict(res, id, result.conflict.holder);
    }
    if (!result.removed) {
      this.logger.warn(`Item not found with ID: ${id}`);
      return res.status(404).json({ error: 'Item not found' });
    }
    this.logger.info(`Deleted item with ID: ${id}`);
    res.status(204).send();
  }

  /**
   * An item with its slot entries, or null.
   */
  getItem(id) {
    return this.contentStore.getItem(id);
  }

  /**
   * All stored items, embedded and independent.
   */
  listItems() {
    return this.contentStore.listItems();
  }

  /**
   * Get the router middleware
   */
  getRouter() {
    return this.router;
  }
}

export default ItemsMiddleware;
