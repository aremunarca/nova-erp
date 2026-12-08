CREATE TABLE `customers` (
    `id` VARCHAR(30) NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `documentId` VARCHAR(32) NULL,
    `phone` VARCHAR(40) NULL,
    `email` VARCHAR(191) NULL,
    `address` VARCHAR(255) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `customers_documentId_key` ON `customers`(`documentId`);
CREATE UNIQUE INDEX `customers_email_key` ON `customers`(`email`);
CREATE INDEX `customers_name_idx` ON `customers`(`name`);
CREATE INDEX `customers_active_createdAt_idx` ON `customers`(`active`, `createdAt`);
