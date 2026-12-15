# Clothing Brand Management System
## Database Design & Requirements Specification

**Version:** 1.0  
**Date:** December 1, 2026  
**Technology:** Next.js, TypeScript, Supabase, PostgreSQL

---

# 1. Project Overview

The Clothing Brand Management System is an administrative dashboard designed to manage the operations of a clothing brand.

The first development phase focuses on:

1. Product Catalog Management.
2. Production Management.
3. Inventory Management.

Sales, orders, Bosta integration, returns, and other business operations will be developed in later phases.

The system will allow the manager to manage products, define their available sizes and colors, record production batches, calculate product costs, and maintain accurate inventory quantities.

## 1.1 Technology Stack

| Component | Technology |
|---|---|
| Frontend | Next.js |
| Programming language | TypeScript |
| Database | Supabase PostgreSQL |
| Backend | Next.js API routes |
| Database management | Supabase CLI and SQL migrations |
| Authentication | Supabase Auth (to be implemented) |
| File storage | Supabase Storage (if required) |

## 1.2 Development Approach

Development will follow this order:

1. Complete the database structure.
2. Implement database functions and business logic.
3. Build the API.
4. Build the user interface.
5. Integrate and test the complete system.

No real product, stock, or production data will be manually inserted during database development. All business data will eventually be entered through the system.

---

# 2. System Scope

## 2.1 Current Development Scope

The current database contains 13 entities divided into three modules.

### Product Catalog

1. Products
2. ProductSizes
3. ProductColors
4. ProductVariants

### Production

5. StockBatches
6. StockBatchItems
7. StockBatchCosts
8. StockBatchExpenses
9. StockBatchCostHistory

### Inventory

10. StockLayers
11. InventoryBalances
12. InventoryMovements
13. OrderItemStockAllocations

## 2.2 Future Development Scope

The following modules are outside the current implementation scope:

- Sales Management
- Bosta Orders Integration
- Direct Sales
- Customer Management
- Returns Management
- Repairs Management
- Shipping and delivery management
- Financial reporting

The current database includes `OrderItemStockAllocations` as preparation for future sales and order integration.

---

# 3. Product Catalog Requirements

## 3.1 Products

The manager must be able to:

- Create different products.
- Edit product information.
- Activate and deactivate products.
- Define a default selling price.
- Define the sizes and colors available for each product.

Each product has one default selling price.

The selling price is shared by all variants of that product. Different sizes and colors do not have separate selling prices.

### Product attributes

| Attribute | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| name | VARCHAR(150) | Product name |
| description | TEXT | Product description |
| default_selling_price | NUMERIC(12,2) | Default selling price |
| is_active | BOOLEAN | Product active status |
| created_at | TIMESTAMPTZ | Creation date |
| updated_at | TIMESTAMPTZ | Last update date |

## 3.2 Product Sizes

Each product has its own sizes.

For example:

Product A:
- S
- M
- L
- XL

Product B:
- 38
- 40
- 42
- 44

A new size is available only for the product to which the manager adds it.

### Attributes

| Attribute | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| product_id | UUID | FK → Products.id |
| name | VARCHAR(50) | Size name |
| is_active | BOOLEAN | Size active status |
| created_at | TIMESTAMPTZ | Creation date |

**Constraint:** A product cannot have duplicate size names.

## 3.3 Product Colors

Each product has its own available colors.

For example:

Product A:
- Black
- White
- Navy

Product B:
- Red
- Beige

### Attributes

| Attribute | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| product_id | UUID | FK → Products.id |
| name | VARCHAR(50) | Color name |
| hex_code | VARCHAR(7) | Color hexadecimal code |
| is_active | BOOLEAN | Color active status |
| created_at | TIMESTAMPTZ | Creation date |

**Constraint:** A product cannot have duplicate color names.

## 3.4 Product Variants

A variant represents one specific size and color combination of a product.

The system automatically generates all possible combinations.

Example:

Product: Classic T-Shirt

| Size | Color |
|---|---|
| S | Black |
| S | White |
| M | Black |
| M | White |

Two sizes and two colors generate four variants.

### Attributes

| Attribute | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| product_id | UUID | FK → Products.id |
| product_size_id | UUID | FK → ProductSizes.id |
| product_color_id | UUID | FK → ProductColors.id |
| sku | VARCHAR(100) | Unique variant SKU |
| is_active | BOOLEAN | Variant active status |
| created_at | TIMESTAMPTZ | Creation date |

### SKU Rules

The confirmed decision is:

**Automatically generated SKU, but editable by the manager.**

- Every variant receives a unique SKU.
- The manager can edit the generated SKU.
- SKU must remain unique across all products.
- Changing a SKU does not change the variant's size or color.

The current database generates an SKU using the variant UUID.

### Variant Generation Rules

- Adding a size automatically generates the missing combinations with the product's existing colors.
- Adding a color automatically generates the missing combinations with the product's existing sizes.
- Existing variants must not be duplicated.
- A size and color must belong to the same product as the variant.

---

# 4. Production Management Requirements

## 4.1 Stock Batches

A stock batch represents one delivery or production batch of a product.

Every delivery must be recorded as a separate stock batch.

Important decisions:

- Each stock batch belongs to exactly one product.
- The same product can have multiple stock batches.
- Different batches can have different production costs.
- The manager specifies quantities for every size/color variant.
- Every variant in the same batch has the same production cost per piece.
- Total production costs are divided equally across all pieces in the batch.
- Additional expenses are also distributed across all pieces.

### Attributes

| Attribute | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| product_id | UUID | FK → Products.id |
| batch_number | VARCHAR(50) | Batch identifier |
| production_date | DATE | Production date |
| received_date | DATE | Date stock is received |
| total_pieces | INTEGER | Total batch pieces |
| status | VARCHAR(30) | Batch status |
| notes | TEXT | Additional notes |
| created_at | TIMESTAMPTZ | Creation date |
| updated_at | TIMESTAMPTZ | Last update |

### Batch Status

The database currently supports:

- Draft
- Confirmed
- Closed

A draft batch must not affect inventory.

A confirmed batch will be added to inventory through the future confirmation operation.

## 4.2 Stock Batch Items

This entity records the quantities of each variant included in a batch.

Example:

Batch: Classic T-Shirt Delivery 001

| Size | Color | Quantity |
|---|---|---:|
| S | Black | 20 |
| S | White | 15 |
| M | Black | 25 |
| M | White | 10 |
| **Total** | | **70** |

### Attributes

| Attribute | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| stock_batch_id | UUID | FK → StockBatches.id |
| product_id | UUID | Product reference |
| product_variant_id | UUID | FK → ProductVariants.id |
| quantity | INTEGER | Quantity of variant |
| created_at | TIMESTAMPTZ | Creation date |

### Rules

- A batch item must reference a variant belonging to the batch's product.
- The same variant cannot be repeated in the same batch.
- Quantity must be greater than zero.
- Total batch pieces are calculated automatically from batch items.

## 4.3 Stock Batch Costs

This entity records the production costs paid for the entire batch.

The manager enters the total amount paid for each category.

### Cost categories

1. Fabric
2. Manufacturer
3. Printing
4. Embroidery
5. Packaging

### Attributes

| Attribute | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| stock_batch_id | UUID | FK → StockBatches.id |
| cost_type | VARCHAR(30) | Cost category |
| amount | NUMERIC(14,2) | Total amount paid |
| created_at | TIMESTAMPTZ | Creation date |
| updated_at | TIMESTAMPTZ | Last update |

Each batch can have one record per production cost category.

## 4.4 Stock Batch Expenses

This entity records additional expenses associated with a batch.

### Expense categories

1. Advertising
2. Photography
3. Other

The manager can add multiple expenses, including multiple expenses under the same category.

### Attributes

| Attribute | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| stock_batch_id | UUID | FK → StockBatches.id |
| expense_type | VARCHAR(30) | Expense category |
| description | TEXT | Expense description |
| amount | NUMERIC(14,2) | Expense amount |
| created_at | TIMESTAMPTZ | Creation date |
| updated_at | TIMESTAMPTZ | Last update |

## 4.5 Production Cost Calculation

The agreed calculation is:

**Total Production Cost**

Fabric + Manufacturer + Printing + Embroidery + Packaging.

**Total Other Expenses**

Advertising + Photography + Other expenses.

**Total Batch Cost**

Total Production Cost + Total Other Expenses.

**Cost Per Piece**

Total Batch Cost ÷ Total Batch Pieces.

All pieces in the same batch receive the same cost per piece.

### Example

| Cost category | Amount |
|---|---:|
| Fabric | 5,000 |
| Manufacturer | 2,000 |
| Printing | 1,000 |
| Embroidery | 500 |
| Packaging | 500 |
| **Production costs** | **9,000** |
| Advertising | 500 |
| Photography | 300 |
| Other | 200 |
| **Other expenses** | **1,000** |
| **Total batch cost** | **10,000** |

If the batch contains 100 pieces:

Cost per piece = 10,000 ÷ 100 = 100.

Therefore, every piece in this batch has a production cost of 100.

## 4.6 Stock Batch Cost History

This entity preserves the history of changes made to production costs and additional expenses.

### Attributes

| Attribute | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| stock_batch_id | UUID | FK → StockBatches.id |
| stock_batch_cost_id | UUID | FK → StockBatchCosts.id, nullable |
| stock_batch_expense_id | UUID | FK → StockBatchExpenses.id, nullable |
| cost_type | VARCHAR(30) | Cost category |
| expense_type | VARCHAR(30) | Expense category |
| description | TEXT | Change description |
| previous_amount | NUMERIC(14,2) | Previous amount |
| new_amount | NUMERIC(14,2) | New amount |
| change_reason | TEXT | Reason for change |
| changed_by | UUID | User who made the change |
| changed_at | TIMESTAMPTZ | Change date |

### Confirmed Cost Editing Rules

- The manager can edit a confirmed batch's costs.
- Previous cost values must be preserved.
- Changes must be recorded in the cost history.
- If production costs change after pieces have been sold, all previous sales must be recalculated using the updated batch cost.
- Quantity editing is not allowed after any stock from that batch has been sold.

---

# 5. Inventory Management Requirements

Inventory is managed at the product variant level.

The system must know how many pieces are available for each product, size, and color.

## 5.1 Stock Layers

A stock layer represents the inventory received from one specific batch item.

Each batch item will have its own stock layer.

This structure is necessary for FIFO costing.

### Attributes

| Attribute | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| stock_batch_item_id | UUID | FK → StockBatchItems.id |
| product_variant_id | UUID | FK → ProductVariants.id |
| original_quantity | INTEGER | Original quantity received |
| remaining_quantity | INTEGER | Remaining physical quantity |
| damaged_quantity | INTEGER | Damaged pieces |
| under_repair_quantity | INTEGER | Pieces under repair |
| initial_unit_cost | NUMERIC(14,4) | Original cost per piece |
| current_unit_cost | NUMERIC(14,4) | Current cost per piece |
| received_at | TIMESTAMPTZ | Stock received date |
| created_at | TIMESTAMPTZ | Creation date |
| updated_at | TIMESTAMPTZ | Last update |

### Important Quantity Rules

Damaged and under-repair pieces remain part of physical stock but are not available for sale.

**Available Quantity**

Remaining Quantity − Damaged Quantity − Under Repair Quantity.

The following constraint is enforced:

Damaged Quantity + Under Repair Quantity must not exceed Remaining Quantity.

## 5.2 Inventory Balances

This entity maintains the current inventory totals for each variant.

Each product variant has exactly one inventory balance record.

### Attributes

| Attribute | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| product_variant_id | UUID | FK → ProductVariants.id |
| on_hand_quantity | INTEGER | Total physical quantity |
| damaged_quantity | INTEGER | Damaged quantity |
| under_repair_quantity | INTEGER | Under-repair quantity |
| updated_at | TIMESTAMPTZ | Last update |

### Available Quantity

Available quantity is calculated using a database view:

inventory_available_stock.

Formula:

Available Quantity = On Hand − Damaged − Under Repair.

The available quantity is not stored separately.

## 5.3 Inventory Movements

Every inventory change must be recorded.

This entity provides a record of how and why inventory quantities changed.

### Attributes

| Attribute | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| product_variant_id | UUID | FK → ProductVariants.id |
| stock_layer_id | UUID | FK → StockLayers.id, nullable |
| movement_type | VARCHAR(40) | Movement category |
| quantity_change | INTEGER | Physical quantity change |
| damaged_quantity_change | INTEGER | Damaged quantity change |
| under_repair_quantity_change | INTEGER | Under-repair quantity change |
| reference_type | VARCHAR(40) | Related operation |
| reference_id | UUID | Related record ID |
| reason | TEXT | Reason for movement |
| created_by | UUID | User responsible |
| created_at | TIMESTAMPTZ | Movement date |

### Supported Movement Types

- StockReceived
- SaleShipped
- DirectSale
- ManualIncrease
- ManualDecrease
- MarkedDamaged
- RestoredFromDamaged
- MarkedUnderRepair
- RestoredFromRepair
- InventoryCorrection

Movement quantities use signed values.

For example:

- Stock increase: positive quantity.
- Stock decrease: negative quantity.
- Damaged quantity increase: positive damaged quantity change.
- Restoration from damage: negative damaged quantity change.

## 5.4 Order Item Stock Allocations

This entity prepares the database for future order and sales integration.

It records which stock layer supplied the products sold in an order.

### Attributes

| Attribute | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| order_item_id | UUID | Future FK to OrderItems |
| stock_layer_id | UUID | FK → StockLayers.id |
| quantity | INTEGER | Allocated quantity |
| unit_cost | NUMERIC(14,4) | Cost per allocated piece |
| total_cost | NUMERIC(18,4) | Generated total cost |
| created_at | TIMESTAMPTZ | Creation date |
| updated_at | TIMESTAMPTZ | Last update |

The total cost is calculated automatically:

Total Cost = Quantity × Unit Cost.

The actual foreign key to OrderItems will be added when the Orders module is implemented.

---

# 6. Confirmed Inventory and Business Rules

This section records the decisions made during requirements discussions.

## 6.1 Stock Receipt

- Every delivery is a separate stock batch.
- Each batch belongs to exactly one product.
- Quantities are specified for every size/color combination.
- Stock is added to inventory when the batch is confirmed.
- Draft batches do not affect inventory.
- Stock quantities are maintained separately for every variant.

## 6.2 Batch Editing

- Confirmed batches can be edited.
- Production costs and additional expenses can be changed.
- Cost changes must be recorded in history.
- If any stock from a batch has been sold, quantity changes to that batch are prohibited.
- Cost changes after sales require recalculation of all historical sales costs.

## 6.3 FIFO

The system uses FIFO (First In, First Out).

When products are sold, the system consumes the oldest available stock first.

FIFO ordering:

1. Earliest received date.
2. Earliest creation timestamp when received dates are equal.

FIFO applies separately to each product variant.

Damaged and under-repair pieces cannot be allocated to sales.

## 6.4 Manual Inventory Adjustments

The manager can manually increase or decrease inventory.

A reason must be recorded for manual reductions.

Every adjustment must produce an inventory movement record.

## 6.5 Damaged and Under-Repair Products

- Damaged products remain part of physical stock.
- Under-repair products remain part of physical stock.
- Neither category is available for sale.
- Each stock layer tracks its damaged and under-repair quantities.
- The manager will eventually decide the disposition of returned products.

## 6.6 Cost Recalculation

Every stock layer has an initial and current unit cost.

The initial unit cost preserves the original batch cost.

The current unit cost represents the updated cost after cost changes.

Historical sales allocations must use the updated costs when batch costs are edited.

---

# 7. Future Sales and Bosta Requirements

The following decisions have already been confirmed for the future development phase.

## 7.1 Bosta Orders

- Bosta will be the primary source of order information.
- The dashboard will fetch order information through the Bosta API.
- Synchronization will use webhooks.
- Product mapping between Bosta and the dashboard will use SKU.
- The system will store the current Bosta order status only.
- Bosta payment structure: one payment per order.

## 7.2 Stock Deduction for Bosta Orders

Stock must only be deducted when the order is shipped.

The system will not deduct stock merely because an order was created.

FIFO allocation will be associated with the shipped order items.

## 7.3 Direct Sales

The system will support direct sales.

Confirmed decisions:

- Direct-sale stock is deducted immediately when the sale is completed.
- One payment per sale.
- Walk-in sales are allowed without customer information.

## 7.4 Returns

- Return disposition is decided per item.
- Returned products may go back to inventory, be marked damaged, or be sent for repair.
- Returned shipping loss is calculated using:

Returned Shipping Loss = Returned Shipping Price − 80.

The system will record the appropriate inventory movements for returned products.

## 7.5 Repairs

The system will only record repair expenses.

A repair workflow with multiple statuses is not required at this stage.

---

# 8. Database Relationships

The main relationships are:

### Product Catalog

- Products 1 → Many ProductSizes.
- Products 1 → Many ProductColors.
- Products 1 → Many ProductVariants.
- ProductSizes 1 → Many ProductVariants.
- ProductColors 1 → Many ProductVariants.

### Production

- Products 1 → Many StockBatches.
- StockBatches 1 → Many StockBatchItems.
- StockBatches 1 → Many StockBatchCosts.
- StockBatches 1 → Many StockBatchExpenses.
- StockBatches 1 → Many StockBatchCostHistory.
- ProductVariants 1 → Many StockBatchItems.

### Inventory

- StockBatchItems 1 → 1 StockLayers.
- ProductVariants 1 → Many StockLayers.
- ProductVariants 1 → 1 InventoryBalances.
- ProductVariants 1 → Many InventoryMovements.
- StockLayers 1 → Many InventoryMovements.
- StockLayers 1 → Many OrderItemStockAllocations.

---

# 9. Implemented Database Structure

The following migrations have been successfully applied to the remote Supabase project.

| Migration | Purpose | Tables |
|---|---|---:|
| 001 | Product Catalog | 4 |
| 002 | Production | 5 |
| 003 | Inventory | 4 |
| **Total** | | **13** |

## 9.1 Implemented Database Features

### Product Catalog

- UUID primary keys.
- Foreign keys.
- Unique product-specific sizes.
- Unique product-specific colors.
- Unique SKU constraint.
- Unique size/color combinations.
- Composite foreign keys to enforce product ownership.
- Automatic SKU generation.
- Automatic variant generation.
- Duplicate prevention.
- Product updated_at trigger.
- Indexes.
- RLS enabled.

### Production

- Batch/product relationship.
- Batch item/product/variant ownership constraints.
- Batch quantity calculation trigger.
- Production cost categories.
- Additional expense categories.
- Cost history structure.
- Batch number uniqueness per product.
- Updated_at triggers.
- Indexes.
- RLS enabled.

### Inventory

- Stock layer structure.
- Damaged and under-repair quantities.
- Initial and current unit costs.
- Inventory balance structure.
- Available stock database view.
- Inventory movement structure.
- FIFO ordering index.
- Future order allocation structure.
- Updated_at triggers.
- Indexes.
- RLS enabled.

---

# 10. Pending Database Implementation

Although all 13 tables have been created, the following operations still need to be implemented.

| Feature | Status |
|---|---|
| Automatic product variant generation | Implemented |
| Automatic SKU generation | Implemented |
| Product ownership constraints | Implemented |
| Batch total pieces calculation | Implemented |
| Production cost calculation | Pending |
| Other expenses distribution | Pending |
| Batch confirmation transaction | Pending |
| Automatic stock layer creation | Pending |
| Automatic inventory balance creation | Pending |
| FIFO allocation engine | Pending |
| Inventory movement generation | Pending |
| Manual inventory adjustment functions | Pending |
| Damaged stock operations | Pending |
| Under-repair stock operations | Pending |
| Batch quantity editing restrictions after sales | Pending |
| Cost history automatic recording | Pending |
| Historical sales cost recalculation | Pending |
| OrderItems foreign key | Pending future Orders module |
| Authentication and authorization | Pending |
| Production and inventory RLS policies | Pending |

## 10.1 Security Notes

RLS is enabled on all 13 tables.

The initial Product Catalog migration includes permissive development policies for anonymous and authenticated access.

Production and Inventory currently have RLS enabled without client access policies.

Before production deployment, all development policies must be replaced with appropriate authenticated manager permissions.

---

# 11. Next Development Phases

The remaining work should follow this sequence.

## Phase 1 — Complete Database Business Logic

Implement PostgreSQL functions and transactional operations for:

1. Product activation and deactivation.
2. Batch confirmation.
3. Production cost calculations.
4. Stock layer creation.
5. Inventory balance updates.
6. FIFO stock consumption.
7. Manual stock adjustments.
8. Damaged and under-repair stock management.
9. Batch cost change history.
10. Historical sales cost recalculation.

## Phase 2 — Build API

Develop Next.js API routes and server-side services for:

- Products.
- Sizes.
- Colors.
- Variants.
- Stock batches.
- Batch costs.
- Batch expenses.
- Batch confirmation.
- Inventory balances.
- Inventory movements.
- Stock adjustments.

## Phase 3 — Build Admin Dashboard

Create the following pages:

1. Dashboard.
2. Products.
3. Product details.
4. Stock batches.
5. Create stock batch.
6. Batch details.
7. Inventory overview.
8. Inventory by product variant.
9. Inventory movements.

## Phase 4 — Future Business Modules

Implement:

- Sales.
- Bosta integration.
- Orders.
- Customers.
- Returns.
- Repairs.
- Financial reports.

---

# 12. Important Design Principles

The following principles should be maintained throughout development:

1. The database is the source of truth for inventory quantities.
2. All important stock operations must be transactional.
3. Stock must be tracked per product variant.
4. Production costs belong to individual stock batches.
5. FIFO must use the actual received date and creation timestamp.
6. Damaged and under-repair stock must not be considered available.
7. Inventory changes must be auditable through inventory movements.
8. Historical cost recalculations must preserve the required allocation records.
9. API operations must validate business rules on the server.
10. The UI must never directly bypass critical inventory operations.
11. Database migrations must remain version-controlled.
12. No real inventory quantities should be changed outside the authorized system operations.

---

# 13. Final Project Status

The first database foundation has been established.

**Completed:**
- Requirements planning.
- Product Catalog database migration.
- Production database migration.
- Inventory database migration.
- Remote Supabase database deployment.

**Not yet completed:**
- Inventory processing engine.
- Production business logic.
- API.
- Authentication and authorization.
- Admin user interface.

**The next milestone is completing the PostgreSQL business logic before beginning API development.**

This document represents the agreed requirements and the database structure implemented in the first three migrations. Pending functionality is explicitly distinguished from functionality already implemented.
