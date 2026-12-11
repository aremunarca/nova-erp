-- AlterTable
ALTER TABLE `customers` ADD COLUMN `code` VARCHAR(20) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `customers_company_id_code_key` ON `customers`(`company_id`, `code`);

-- CreateTable
CREATE TABLE `sellers` (
    `id` VARCHAR(30) NOT NULL,
    `company_id` VARCHAR(30) NOT NULL,
    `code` VARCHAR(20) NULL,
    `name` VARCHAR(160) NOT NULL,
    `phone` VARCHAR(60) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `sellers_company_id_name_idx`(`company_id`, `name`),
    INDEX `sellers_company_id_active_idx`(`company_id`, `active`),
    UNIQUE INDEX `sellers_company_id_code_key`(`company_id`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AlterTable
ALTER TABLE `pending_accounts` ADD COLUMN `seller_id` VARCHAR(30) NULL;

-- CreateIndex
CREATE INDEX `pending_accounts_company_id_seller_id_idx` ON `pending_accounts`(`company_id`, `seller_id`);

-- AddForeignKey
ALTER TABLE `sellers` ADD CONSTRAINT `sellers_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pending_accounts` ADD CONSTRAINT `pending_accounts_seller_id_fkey` FOREIGN KEY (`seller_id`) REFERENCES `sellers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
