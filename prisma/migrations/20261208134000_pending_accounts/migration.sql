-- AlterTable
ALTER TABLE `sales` ADD COLUMN `paymentCondition` ENUM('CASH', 'CREDIT') NOT NULL DEFAULT 'CASH';

-- CreateTable
CREATE TABLE `pending_accounts` (
    `id` VARCHAR(30) NOT NULL,
    `number` INTEGER NOT NULL AUTO_INCREMENT,
    `saleId` VARCHAR(30) NULL,
    `customerId` VARCHAR(30) NOT NULL,
    `status` ENUM('PENDING', 'PARTIAL', 'PAID') NOT NULL DEFAULT 'PENDING',
    `totalUsd` DECIMAL(14, 2) NOT NULL,
    `totalBs` DECIMAL(18, 2) NOT NULL,
    `paidUsd` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `paidBs` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `balanceUsd` DECIMAL(14, 2) NOT NULL,
    `balanceBs` DECIMAL(18, 2) NOT NULL,
    `dueDate` DATE NULL,
    `note` VARCHAR(255) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `pending_accounts_number_key`(`number`),
    UNIQUE INDEX `pending_accounts_saleId_key`(`saleId`),
    INDEX `pending_accounts_customerId_status_idx`(`customerId`, `status`),
    INDEX `pending_accounts_status_dueDate_idx`(`status`, `dueDate`),
    INDEX `pending_accounts_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pending_account_payments` (
    `id` VARCHAR(30) NOT NULL,
    `pendingAccountId` VARCHAR(30) NOT NULL,
    `method` ENUM('CASH', 'CARD', 'TRANSFER') NOT NULL,
    `currency` ENUM('VES', 'USD') NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `exchangeRate` DECIMAL(18, 8) NOT NULL,
    `amountUsd` DECIMAL(14, 2) NOT NULL,
    `amountBs` DECIMAL(18, 2) NOT NULL,
    `note` VARCHAR(255) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `pending_account_payments_pendingAccountId_createdAt_idx`(`pendingAccountId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `pending_accounts` ADD CONSTRAINT `pending_accounts_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `sales`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pending_accounts` ADD CONSTRAINT `pending_accounts_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pending_account_payments` ADD CONSTRAINT `pending_account_payments_pendingAccountId_fkey` FOREIGN KEY (`pendingAccountId`) REFERENCES `pending_accounts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
