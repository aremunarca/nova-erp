CREATE TABLE `products` (
    `id` VARCHAR(30) NOT NULL,
    `sku` VARCHAR(80) NULL,
    `name` VARCHAR(160) NOT NULL,
    `category` VARCHAR(100) NULL,
    `location` VARCHAR(100) NULL,
    `type` ENUM('GOODS', 'RAW_MATERIAL', 'RECIPE', 'SERVICE') NOT NULL DEFAULT 'GOODS',
    `unit` VARCHAR(24) NOT NULL DEFAULT 'Und.',
    `costUsd` DECIMAL(14, 6) NOT NULL DEFAULT 0,
    `priceUsd` DECIMAL(14, 6) NOT NULL,
    `stock` DECIMAL(14, 3) NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `sales` (
    `id` VARCHAR(30) NOT NULL,
    `number` INTEGER NOT NULL AUTO_INCREMENT,
    `customerId` VARCHAR(30) NULL,
    `channel` VARCHAR(60) NOT NULL DEFAULT 'Principal',
    `exchangeRate` DECIMAL(18, 8) NOT NULL,
    `exchangeRateDate` DATE NOT NULL,
    `totalUsd` DECIMAL(14, 2) NOT NULL,
    `totalBs` DECIMAL(18, 2) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`),
    UNIQUE KEY `sales_number_key` (`number`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `sale_payments` (
    `id` VARCHAR(30) NOT NULL,
    `saleId` VARCHAR(30) NOT NULL,
    `method` ENUM('CASH', 'CARD', 'TRANSFER') NOT NULL,
    `currency` ENUM('VES', 'USD') NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `sale_items` (
    `id` VARCHAR(30) NOT NULL,
    `saleId` VARCHAR(30) NOT NULL,
    `productId` VARCHAR(30) NULL,
    `productName` VARCHAR(160) NOT NULL,
    `sku` VARCHAR(80) NULL,
    `unit` VARCHAR(24) NOT NULL,
    `quantity` DECIMAL(14, 3) NOT NULL,
    `unitPriceUsd` DECIMAL(14, 6) NOT NULL,
    `subtotalUsd` DECIMAL(14, 2) NOT NULL,
    `subtotalBs` DECIMAL(18, 2) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `recipe_components` (
    `recipeId` VARCHAR(30) NOT NULL,
    `componentId` VARCHAR(30) NOT NULL,
    `quantity` DECIMAL(14, 3) NOT NULL,

    PRIMARY KEY (`recipeId`, `componentId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `inventory_movements` (
    `id` VARCHAR(30) NOT NULL,
    `productId` VARCHAR(30) NOT NULL,
    `saleId` VARCHAR(30) NULL,
    `type` ENUM('IN', 'OUT', 'TRANSFER', 'PRODUCTION') NOT NULL,
    `quantity` DECIMAL(14, 3) NOT NULL,
    `unitCostUsd` DECIMAL(14, 6) NULL,
    `fromLocation` VARCHAR(100) NULL,
    `toLocation` VARCHAR(100) NULL,
    `note` VARCHAR(255) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `products_sku_key` ON `products`(`sku`);
CREATE INDEX `products_active_category_name_idx` ON `products`(`active`, `category`, `name`);
CREATE INDEX `products_active_location_idx` ON `products`(`active`, `location`);

CREATE INDEX `sales_customerId_createdAt_idx` ON `sales`(`customerId`, `createdAt`);
CREATE INDEX `sales_createdAt_idx` ON `sales`(`createdAt`);

CREATE INDEX `sale_payments_saleId_idx` ON `sale_payments`(`saleId`);
CREATE INDEX `sale_items_saleId_productId_idx` ON `sale_items`(`saleId`, `productId`);
CREATE INDEX `sale_items_productId_idx` ON `sale_items`(`productId`);
CREATE INDEX `recipe_components_componentId_idx` ON `recipe_components`(`componentId`);
CREATE INDEX `inventory_movements_productId_createdAt_idx` ON `inventory_movements`(`productId`, `createdAt`);
CREATE INDEX `inventory_movements_saleId_idx` ON `inventory_movements`(`saleId`);

ALTER TABLE `sales` ADD CONSTRAINT `sales_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `sale_payments` ADD CONSTRAINT `sale_payments_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `sales`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `sale_items` ADD CONSTRAINT `sale_items_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `sales`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `sale_items` ADD CONSTRAINT `sale_items_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `recipe_components` ADD CONSTRAINT `recipe_components_recipeId_fkey` FOREIGN KEY (`recipeId`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `recipe_components` ADD CONSTRAINT `recipe_components_componentId_fkey` FOREIGN KEY (`componentId`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `inventory_movements` ADD CONSTRAINT `inventory_movements_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `inventory_movements` ADD CONSTRAINT `inventory_movements_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `sales`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
