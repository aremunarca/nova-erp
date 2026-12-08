-- AlterTable
ALTER TABLE `pending_accounts`
    ADD COLUMN `type` ENUM('RECEIVABLE', 'PAYABLE') NOT NULL DEFAULT 'RECEIVABLE',
    ADD COLUMN `subjectName` VARCHAR(160) NULL,
    MODIFY `customerId` VARCHAR(30) NULL;

-- AlterTable
ALTER TABLE `pending_account_payments`
    ADD COLUMN `bankAccountId` VARCHAR(30) NULL,
    ADD COLUMN `paymentMethodName` VARCHAR(80) NULL,
    MODIFY `note` VARCHAR(500) NULL;

-- AlterTable
ALTER TABLE `bank_movements`
    MODIFY `type` ENUM('IN', 'OUT', 'TRANSFER_IN', 'TRANSFER_OUT') NOT NULL,
    ADD COLUMN `exchangeRate` DECIMAL(18, 8) NULL,
    ADD COLUMN `commission` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `performedBy` VARCHAR(80) NOT NULL DEFAULT 'Sistema';

-- CreateTable
CREATE TABLE `bank_payment_methods` (
    `id` VARCHAR(30) NOT NULL,
    `bankAccountId` VARCHAR(30) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `commissionPct` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `bank_payment_methods_bankAccountId_active_idx`(`bankAccountId`, `active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `pending_accounts_type_status_dueDate_idx` ON `pending_accounts`(`type`, `status`, `dueDate`);

-- CreateIndex
CREATE INDEX `pending_account_payments_bankAccountId_idx` ON `pending_account_payments`(`bankAccountId`);

-- AddForeignKey
ALTER TABLE `pending_account_payments` ADD CONSTRAINT `pending_account_payments_bankAccountId_fkey` FOREIGN KEY (`bankAccountId`) REFERENCES `bank_accounts`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bank_payment_methods` ADD CONSTRAINT `bank_payment_methods_bankAccountId_fkey` FOREIGN KEY (`bankAccountId`) REFERENCES `bank_accounts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
