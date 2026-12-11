-- DropForeignKey
ALTER TABLE `bank_movements` DROP FOREIGN KEY `bank_movements_bankAccountId_fkey`;
ALTER TABLE `bank_payment_methods` DROP FOREIGN KEY `bank_payment_methods_bankAccountId_fkey`;
ALTER TABLE `inventory_movements` DROP FOREIGN KEY `inventory_movements_productId_fkey`;
ALTER TABLE `inventory_movements` DROP FOREIGN KEY `inventory_movements_saleId_fkey`;
ALTER TABLE `pending_account_payments` DROP FOREIGN KEY `pending_account_payments_bankAccountId_fkey`;
ALTER TABLE `pending_account_payments` DROP FOREIGN KEY `pending_account_payments_pendingAccountId_fkey`;
ALTER TABLE `pending_accounts` DROP FOREIGN KEY `pending_accounts_customerId_fkey`;
ALTER TABLE `pending_accounts` DROP FOREIGN KEY `pending_accounts_saleId_fkey`;
ALTER TABLE `recipe_components` DROP FOREIGN KEY `recipe_components_componentId_fkey`;
ALTER TABLE `recipe_components` DROP FOREIGN KEY `recipe_components_recipeId_fkey`;
ALTER TABLE `sale_items` DROP FOREIGN KEY `sale_items_productId_fkey`;
ALTER TABLE `sale_items` DROP FOREIGN KEY `sale_items_saleId_fkey`;
ALTER TABLE `sale_payments` DROP FOREIGN KEY `sale_payments_saleId_fkey`;
ALTER TABLE `sales` DROP FOREIGN KEY `sales_customerId_fkey`;

-- Quitar AUTO_INCREMENT ANTES de eliminar los índices únicos
ALTER TABLE `pending_accounts` MODIFY `number` INTEGER NOT NULL;
ALTER TABLE `sales` MODIFY `number` INTEGER NOT NULL;

-- DropIndex
DROP INDEX `bank_accounts_active_currency_idx` ON `bank_accounts`;
DROP INDEX `bank_movements_bankAccountId_createdAt_idx` ON `bank_movements`;
DROP INDEX `bank_payment_methods_bankAccountId_active_idx` ON `bank_payment_methods`;
DROP INDEX `customers_active_createdAt_idx` ON `customers`;
DROP INDEX `customers_documentId_key` ON `customers`;
DROP INDEX `customers_email_key` ON `customers`;
DROP INDEX `customers_name_idx` ON `customers`;
DROP INDEX `inventory_movements_productId_createdAt_idx` ON `inventory_movements`;
DROP INDEX `inventory_movements_saleId_idx` ON `inventory_movements`;
DROP INDEX `pending_account_payments_bankAccountId_idx` ON `pending_account_payments`;
DROP INDEX `pending_account_payments_pendingAccountId_createdAt_idx` ON `pending_account_payments`;
DROP INDEX `pending_accounts_createdAt_idx` ON `pending_accounts`;
DROP INDEX `pending_accounts_customerId_status_idx` ON `pending_accounts`;
DROP INDEX `pending_accounts_number_key` ON `pending_accounts`;
DROP INDEX `pending_accounts_saleId_key` ON `pending_accounts`;
DROP INDEX `pending_accounts_status_dueDate_idx` ON `pending_accounts`;
DROP INDEX `pending_accounts_type_status_dueDate_idx` ON `pending_accounts`;
DROP INDEX `products_active_category_name_idx` ON `products`;
DROP INDEX `products_active_location_idx` ON `products`;
DROP INDEX `products_sku_key` ON `products`;
DROP INDEX `recipe_components_componentId_idx` ON `recipe_components`;
DROP INDEX `sale_items_productId_idx` ON `sale_items`;
DROP INDEX `sale_items_saleId_productId_idx` ON `sale_items`;
DROP INDEX `sale_payments_saleId_idx` ON `sale_payments`;
DROP INDEX `sales_createdAt_idx` ON `sales`;
DROP INDEX `sales_customerId_createdAt_idx` ON `sales`;
DROP INDEX `sales_number_key` ON `sales`;

-- AlterTable
ALTER TABLE `bank_accounts` DROP COLUMN `accountNumber`,
    DROP COLUMN `accountType`,
    DROP COLUMN `bankName`,
    DROP COLUMN `createdAt`,
    DROP COLUMN `updatedAt`,
    ADD COLUMN `account_number` VARCHAR(60) NULL,
    ADD COLUMN `account_type` ENUM('CHECKING', 'SAVINGS', 'CASH', 'DIGITAL') NOT NULL DEFAULT 'CHECKING',
    ADD COLUMN `bank_name` VARCHAR(120) NOT NULL,
    ADD COLUMN `company_id` VARCHAR(30) NOT NULL,
    ADD COLUMN `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `updated_at` DATETIME(3) NOT NULL;

-- AlterTable
ALTER TABLE `bank_movements` DROP COLUMN `bankAccountId`,
    DROP COLUMN `createdAt`,
    DROP COLUMN `exchangeRate`,
    DROP COLUMN `performedBy`,
    ADD COLUMN `bank_account_id` VARCHAR(30) NOT NULL,
    ADD COLUMN `company_id` VARCHAR(30) NOT NULL,
    ADD COLUMN `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `exchange_rate` DECIMAL(18, 8) NULL,
    ADD COLUMN `performed_by` VARCHAR(80) NOT NULL DEFAULT 'Sistema';

-- AlterTable
ALTER TABLE `bank_payment_methods` DROP COLUMN `bankAccountId`,
    DROP COLUMN `commissionPct`,
    DROP COLUMN `createdAt`,
    ADD COLUMN `bank_account_id` VARCHAR(30) NOT NULL,
    ADD COLUMN `commission_pct` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `out_commission_pct` DECIMAL(5, 2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `customers` DROP COLUMN `createdAt`,
    DROP COLUMN `documentId`,
    DROP COLUMN `updatedAt`,
    ADD COLUMN `company_id` VARCHAR(30) NOT NULL,
    ADD COLUMN `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `document_id` VARCHAR(32) NULL,
    ADD COLUMN `updated_at` DATETIME(3) NOT NULL;

-- AlterTable
ALTER TABLE `inventory_movements` DROP COLUMN `createdAt`,
    DROP COLUMN `fromLocation`,
    DROP COLUMN `productId`,
    DROP COLUMN `saleId`,
    DROP COLUMN `toLocation`,
    DROP COLUMN `unitCostUsd`,
    ADD COLUMN `company_id` VARCHAR(30) NOT NULL,
    ADD COLUMN `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `from_location` VARCHAR(100) NULL,
    ADD COLUMN `product_id` VARCHAR(30) NOT NULL,
    ADD COLUMN `sale_id` VARCHAR(30) NULL,
    ADD COLUMN `to_location` VARCHAR(100) NULL,
    ADD COLUMN `unit_cost_usd` DECIMAL(14, 6) NULL;

-- AlterTable
ALTER TABLE `pending_account_payments` DROP COLUMN `amountBs`,
    DROP COLUMN `amountUsd`,
    DROP COLUMN `bankAccountId`,
    DROP COLUMN `createdAt`,
    DROP COLUMN `exchangeRate`,
    DROP COLUMN `paymentMethodName`,
    DROP COLUMN `pendingAccountId`,
    ADD COLUMN `amount_bs` DECIMAL(18, 2) NOT NULL,
    ADD COLUMN `amount_usd` DECIMAL(14, 2) NOT NULL,
    ADD COLUMN `bank_account_id` VARCHAR(30) NULL,
    ADD COLUMN `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `exchange_rate` DECIMAL(18, 8) NOT NULL,
    ADD COLUMN `payment_method_name` VARCHAR(80) NULL,
    ADD COLUMN `pending_account_id` VARCHAR(30) NOT NULL;

-- AlterTable
ALTER TABLE `pending_accounts` DROP COLUMN `balanceBs`,
    DROP COLUMN `balanceUsd`,
    DROP COLUMN `createdAt`,
    DROP COLUMN `customerId`,
    DROP COLUMN `dueDate`,
    DROP COLUMN `paidBs`,
    DROP COLUMN `paidUsd`,
    DROP COLUMN `saleId`,
    DROP COLUMN `subjectName`,
    DROP COLUMN `totalBs`,
    DROP COLUMN `totalUsd`,
    DROP COLUMN `updatedAt`,
    ADD COLUMN `balance_bs` DECIMAL(18, 2) NOT NULL,
    ADD COLUMN `balance_usd` DECIMAL(14, 2) NOT NULL,
    ADD COLUMN `company_id` VARCHAR(30) NOT NULL,
    ADD COLUMN `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `customer_id` VARCHAR(30) NULL,
    ADD COLUMN `due_date` DATE NULL,
    ADD COLUMN `paid_bs` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `paid_usd` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `sale_id` VARCHAR(30) NULL,
    ADD COLUMN `subject_name` VARCHAR(160) NULL,
    ADD COLUMN `total_bs` DECIMAL(18, 2) NOT NULL,
    ADD COLUMN `total_usd` DECIMAL(14, 2) NOT NULL,
    ADD COLUMN `updated_at` DATETIME(3) NOT NULL;

-- AlterTable
ALTER TABLE `products` DROP COLUMN `costUsd`,
    DROP COLUMN `createdAt`,
    DROP COLUMN `priceUsd`,
    DROP COLUMN `updatedAt`,
    ADD COLUMN `company_id` VARCHAR(30) NOT NULL,
    ADD COLUMN `cost_usd` DECIMAL(14, 6) NOT NULL DEFAULT 0,
    ADD COLUMN `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `description` VARCHAR(500) NULL,
    ADD COLUMN `expires_at` DATE NULL,
    ADD COLUMN `price_usd` DECIMAL(14, 6) NOT NULL,
    ADD COLUMN `safety_stock` DECIMAL(14, 3) NOT NULL DEFAULT 0,
    ADD COLUMN `updated_at` DATETIME(3) NOT NULL;

-- AlterTable
ALTER TABLE `recipe_components` DROP PRIMARY KEY,
    DROP COLUMN `componentId`,
    DROP COLUMN `recipeId`,
    ADD COLUMN `component_id` VARCHAR(30) NOT NULL,
    ADD COLUMN `recipe_id` VARCHAR(30) NOT NULL,
    ADD PRIMARY KEY (`recipe_id`, `component_id`);

-- AlterTable
ALTER TABLE `sale_items` DROP COLUMN `productId`,
    DROP COLUMN `productName`,
    DROP COLUMN `saleId`,
    DROP COLUMN `subtotalBs`,
    DROP COLUMN `subtotalUsd`,
    DROP COLUMN `unitPriceUsd`,
    ADD COLUMN `product_id` VARCHAR(30) NULL,
    ADD COLUMN `product_name` VARCHAR(160) NOT NULL,
    ADD COLUMN `sale_id` VARCHAR(30) NOT NULL,
    ADD COLUMN `subtotal_bs` DECIMAL(18, 2) NOT NULL,
    ADD COLUMN `subtotal_usd` DECIMAL(14, 2) NOT NULL,
    ADD COLUMN `unit_price_usd` DECIMAL(14, 6) NOT NULL;

-- AlterTable
ALTER TABLE `sale_payments` DROP COLUMN `saleId`,
    ADD COLUMN `sale_id` VARCHAR(30) NOT NULL;

-- AlterTable
ALTER TABLE `sales` DROP COLUMN `createdAt`,
    DROP COLUMN `customerId`,
    DROP COLUMN `exchangeRate`,
    DROP COLUMN `exchangeRateDate`,
    DROP COLUMN `paymentCondition`,
    DROP COLUMN `totalBs`,
    DROP COLUMN `totalUsd`,
    ADD COLUMN `change_bs` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `change_usd` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `company_id` VARCHAR(30) NOT NULL,
    ADD COLUMN `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `customer_id` VARCHAR(30) NULL,
    ADD COLUMN `exchange_rate` DECIMAL(18, 8) NOT NULL,
    ADD COLUMN `exchange_rate_date` DATE NOT NULL,
    ADD COLUMN `extra_charge_usd` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `igtf_usd` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `iva_usd` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `notes` VARCHAR(255) NULL,
    ADD COLUMN `payment_condition` ENUM('CASH', 'CREDIT') NOT NULL DEFAULT 'CASH',
    ADD COLUMN `subtotal_usd` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `total_bs` DECIMAL(18, 2) NOT NULL,
    ADD COLUMN `total_usd` DECIMAL(14, 2) NOT NULL;

-- CreateTable
CREATE TABLE `companies` (
    `id` VARCHAR(30) NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `tax_id` VARCHAR(32) NULL,
    `phone` VARCHAR(40) NULL,
    `email` VARCHAR(191) NULL,
    `address` VARCHAR(255) NULL,
    `logo_url` VARCHAR(500) NULL,
    `base_currency` ENUM('VES', 'USD') NOT NULL DEFAULT 'USD',
    `active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `companies_tax_id_key`(`tax_id`),
    INDEX `companies_active_idx`(`active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `users` (
    `id` VARCHAR(30) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `full_name` VARCHAR(100) NOT NULL,
    `role` ENUM('OWNER', 'ADMIN', 'MANAGER', 'ACCOUNTANT', 'CASHIER', 'VIEWER') NOT NULL DEFAULT 'VIEWER',
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `token_version` INTEGER NOT NULL DEFAULT 0,
    `active_company_id` VARCHAR(30) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `users_email_key`(`email`),
    INDEX `users_is_active_idx`(`is_active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `company_users` (
    `id` VARCHAR(30) NOT NULL,
    `company_id` VARCHAR(30) NOT NULL,
    `user_id` VARCHAR(30) NOT NULL,
    `role` ENUM('OWNER', 'ADMIN', 'MANAGER', 'ACCOUNTANT', 'CASHIER', 'VIEWER') NOT NULL DEFAULT 'VIEWER',
    `company_role_id` VARCHAR(30) NULL,
    `is_default` BOOLEAN NOT NULL DEFAULT false,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `company_users_user_id_active_idx`(`user_id`, `active`),
    INDEX `company_users_company_role_id_idx`(`company_role_id`),
    UNIQUE INDEX `company_users_company_id_user_id_key`(`company_id`, `user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `company_roles` (
    `id` VARCHAR(30) NOT NULL,
    `company_id` VARCHAR(30) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `description` VARCHAR(255) NULL,
    `sidebar_items` TEXT NOT NULL,
    `is_default` BOOLEAN NOT NULL DEFAULT false,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `company_roles_company_id_active_idx`(`company_id`, `active`),
    UNIQUE INDEX `company_roles_company_id_name_key`(`company_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `super_admins` (
    `id` VARCHAR(30) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `full_name` VARCHAR(100) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `super_admins_email_key`(`email`),
    INDEX `super_admins_is_active_idx`(`is_active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `super_admin_sessions` (
    `id` VARCHAR(30) NOT NULL,
    `super_admin_id` VARCHAR(30) NOT NULL,
    `token_hash` VARCHAR(255) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `revoked` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `super_admin_sessions_token_hash_key`(`token_hash`),
    INDEX `super_admin_sessions_super_admin_id_revoked_idx`(`super_admin_id`, `revoked`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `refresh_tokens` (
    `id` VARCHAR(30) NOT NULL,
    `user_id` VARCHAR(30) NOT NULL,
    `token_hash` VARCHAR(255) NOT NULL,
    `user_agent` VARCHAR(255) NULL,
    `ip_address` VARCHAR(45) NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `revoked` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `refresh_tokens_token_hash_key`(`token_hash`),
    INDEX `refresh_tokens_user_id_revoked_idx`(`user_id`, `revoked`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `password_reset_tokens` (
    `id` VARCHAR(30) NOT NULL,
    `user_id` VARCHAR(30) NOT NULL,
    `token_hash` VARCHAR(255) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `used_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `password_reset_tokens_token_hash_key`(`token_hash`),
    INDEX `password_reset_tokens_user_id_idx`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `expenses` (
    `id` VARCHAR(30) NOT NULL,
    `company_id` VARCHAR(30) NOT NULL,
    `bank_account_id` VARCHAR(30) NULL,
    `type` ENUM('FIXED', 'VARIABLE') NOT NULL DEFAULT 'VARIABLE',
    `status` ENUM('PENDING', 'PAID') NOT NULL DEFAULT 'PAID',
    `name` VARCHAR(160) NOT NULL,
    `description` VARCHAR(255) NULL,
    `amount_usd` DECIMAL(14, 2) NOT NULL,
    `paid_usd` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `payment_day` INTEGER NULL,
    `expense_date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `due_date` DATE NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `expenses_company_id_type_expense_date_idx`(`company_id`, `type`, `expense_date`),
    INDEX `expenses_company_id_expense_date_idx`(`company_id`, `expense_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `bank_accounts_company_id_active_currency_idx` ON `bank_accounts`(`company_id`, `active`, `currency`);
CREATE INDEX `bank_movements_company_id_bank_account_id_created_at_idx` ON `bank_movements`(`company_id`, `bank_account_id`, `created_at`);
CREATE INDEX `bank_movements_company_id_created_at_idx` ON `bank_movements`(`company_id`, `created_at`);
CREATE INDEX `bank_payment_methods_bank_account_id_active_idx` ON `bank_payment_methods`(`bank_account_id`, `active`);
CREATE INDEX `customers_company_id_name_idx` ON `customers`(`company_id`, `name`);
CREATE INDEX `customers_company_id_active_created_at_idx` ON `customers`(`company_id`, `active`, `created_at`);
CREATE UNIQUE INDEX `customers_company_id_document_id_key` ON `customers`(`company_id`, `document_id`);
CREATE UNIQUE INDEX `customers_company_id_email_key` ON `customers`(`company_id`, `email`);
CREATE INDEX `inventory_movements_company_id_product_id_created_at_idx` ON `inventory_movements`(`company_id`, `product_id`, `created_at`);
CREATE INDEX `inventory_movements_company_id_created_at_idx` ON `inventory_movements`(`company_id`, `created_at`);
CREATE INDEX `inventory_movements_sale_id_idx` ON `inventory_movements`(`sale_id`);
CREATE INDEX `pending_account_payments_pending_account_id_created_at_idx` ON `pending_account_payments`(`pending_account_id`, `created_at`);
CREATE INDEX `pending_account_payments_bank_account_id_idx` ON `pending_account_payments`(`bank_account_id`);
CREATE UNIQUE INDEX `pending_accounts_sale_id_key` ON `pending_accounts`(`sale_id`);
CREATE INDEX `pending_accounts_company_id_type_status_due_date_idx` ON `pending_accounts`(`company_id`, `type`, `status`, `due_date`);
CREATE INDEX `pending_accounts_company_id_customer_id_status_idx` ON `pending_accounts`(`company_id`, `customer_id`, `status`);
CREATE INDEX `pending_accounts_company_id_status_due_date_idx` ON `pending_accounts`(`company_id`, `status`, `due_date`);
CREATE INDEX `pending_accounts_company_id_created_at_idx` ON `pending_accounts`(`company_id`, `created_at`);
CREATE UNIQUE INDEX `pending_accounts_company_id_number_key` ON `pending_accounts`(`company_id`, `number`);
CREATE INDEX `products_company_id_active_category_name_idx` ON `products`(`company_id`, `active`, `category`, `name`);
CREATE INDEX `products_company_id_active_location_idx` ON `products`(`company_id`, `active`, `location`);
CREATE UNIQUE INDEX `products_company_id_sku_key` ON `products`(`company_id`, `sku`);
CREATE INDEX `recipe_components_component_id_idx` ON `recipe_components`(`component_id`);
CREATE INDEX `sale_items_sale_id_product_id_idx` ON `sale_items`(`sale_id`, `product_id`);
CREATE INDEX `sale_items_product_id_idx` ON `sale_items`(`product_id`);
CREATE INDEX `sale_payments_sale_id_idx` ON `sale_payments`(`sale_id`);
CREATE INDEX `sales_company_id_customer_id_created_at_idx` ON `sales`(`company_id`, `customer_id`, `created_at`);
CREATE INDEX `sales_company_id_created_at_idx` ON `sales`(`company_id`, `created_at`);
CREATE UNIQUE INDEX `sales_company_id_number_key` ON `sales`(`company_id`, `number`);

-- AddForeignKey
ALTER TABLE `company_users` ADD CONSTRAINT `company_users_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `company_users` ADD CONSTRAINT `company_users_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `company_users` ADD CONSTRAINT `company_users_company_role_id_fkey` FOREIGN KEY (`company_role_id`) REFERENCES `company_roles`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `company_roles` ADD CONSTRAINT `company_roles_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `super_admin_sessions` ADD CONSTRAINT `super_admin_sessions_super_admin_id_fkey` FOREIGN KEY (`super_admin_id`) REFERENCES `super_admins`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `refresh_tokens` ADD CONSTRAINT `refresh_tokens_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `password_reset_tokens` ADD CONSTRAINT `password_reset_tokens_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `customers` ADD CONSTRAINT `customers_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `products` ADD CONSTRAINT `products_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `recipe_components` ADD CONSTRAINT `recipe_components_recipe_id_fkey` FOREIGN KEY (`recipe_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `recipe_components` ADD CONSTRAINT `recipe_components_component_id_fkey` FOREIGN KEY (`component_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `sales` ADD CONSTRAINT `sales_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `sales` ADD CONSTRAINT `sales_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `sale_payments` ADD CONSTRAINT `sale_payments_sale_id_fkey` FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `sale_items` ADD CONSTRAINT `sale_items_sale_id_fkey` FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `sale_items` ADD CONSTRAINT `sale_items_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `inventory_movements` ADD CONSTRAINT `inventory_movements_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `inventory_movements` ADD CONSTRAINT `inventory_movements_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `inventory_movements` ADD CONSTRAINT `inventory_movements_sale_id_fkey` FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `pending_accounts` ADD CONSTRAINT `pending_accounts_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `pending_accounts` ADD CONSTRAINT `pending_accounts_sale_id_fkey` FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `pending_accounts` ADD CONSTRAINT `pending_accounts_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `pending_account_payments` ADD CONSTRAINT `pending_account_payments_pending_account_id_fkey` FOREIGN KEY (`pending_account_id`) REFERENCES `pending_accounts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `pending_account_payments` ADD CONSTRAINT `pending_account_payments_bank_account_id_fkey` FOREIGN KEY (`bank_account_id`) REFERENCES `bank_accounts`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `bank_accounts` ADD CONSTRAINT `bank_accounts_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `bank_payment_methods` ADD CONSTRAINT `bank_payment_methods_bank_account_id_fkey` FOREIGN KEY (`bank_account_id`) REFERENCES `bank_accounts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `bank_movements` ADD CONSTRAINT `bank_movements_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `bank_movements` ADD CONSTRAINT `bank_movements_bank_account_id_fkey` FOREIGN KEY (`bank_account_id`) REFERENCES `bank_accounts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `expenses` ADD CONSTRAINT `expenses_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `expenses` ADD CONSTRAINT `expenses_bank_account_id_fkey` FOREIGN KEY (`bank_account_id`) REFERENCES `bank_accounts`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;