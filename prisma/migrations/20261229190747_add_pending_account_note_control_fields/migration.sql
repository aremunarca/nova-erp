-- AlterTable
ALTER TABLE `pending_accounts` ADD COLUMN `document_number` VARCHAR(60) NULL,
    ADD COLUMN `issue_date` DATE NULL;

-- CreateIndex
CREATE INDEX `pending_accounts_company_id_issue_date_idx` ON `pending_accounts`(`company_id`, `issue_date`);

-- CreateIndex
CREATE INDEX `pending_accounts_company_id_document_number_idx` ON `pending_accounts`(`company_id`, `document_number`);
