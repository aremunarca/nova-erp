-- CreateTable
CREATE TABLE `pending_account_follow_ups` (
    `id` VARCHAR(30) NOT NULL,
    `pending_account_id` VARCHAR(30) NOT NULL,
    `user_id` VARCHAR(30) NULL,
    `author_name` VARCHAR(120) NULL,
    `comment` VARCHAR(1000) NOT NULL,
    `channel` VARCHAR(20) NOT NULL DEFAULT 'NOTE',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `pending_account_follow_ups_pending_account_id_created_at_idx`(`pending_account_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `pending_account_follow_ups` ADD CONSTRAINT `pending_account_follow_ups_pending_account_id_fkey` FOREIGN KEY (`pending_account_id`) REFERENCES `pending_accounts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
