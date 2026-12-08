-- CreateTable
CREATE TABLE `bank_accounts` (
    `id` VARCHAR(30) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `bankName` VARCHAR(120) NOT NULL,
    `accountNumber` VARCHAR(60) NULL,
    `accountType` ENUM('CHECKING', 'SAVINGS', 'CASH', 'DIGITAL') NOT NULL DEFAULT 'CHECKING',
    `currency` ENUM('VES', 'USD') NOT NULL DEFAULT 'VES',
    `balance` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `bank_accounts_active_currency_idx`(`active`, `currency`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bank_movements` (
    `id` VARCHAR(30) NOT NULL,
    `bankAccountId` VARCHAR(30) NOT NULL,
    `type` ENUM('IN', 'OUT') NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `reference` VARCHAR(80) NULL,
    `note` VARCHAR(255) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `bank_movements_bankAccountId_createdAt_idx`(`bankAccountId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `bank_movements` ADD CONSTRAINT `bank_movements_bankAccountId_fkey` FOREIGN KEY (`bankAccountId`) REFERENCES `bank_accounts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
