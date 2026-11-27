# TekGenie Proctor – Bulk Question Import

## Supported formats
- Excel workbook: `.xlsx`
- UTF-8 CSV: `.csv`
- Maximum upload size: 10 MB
- Maximum rows per import: 2,000

## Required header row (exact order)
`question, subject, topic, option a, option b, option c, option d, correct answer, difficulty, marks, explanation`

Every row must contain a question of at least 5 characters, a subject, all four MCQ options, a correct answer of A/B/C/D, difficulty Easy/Medium/Hard, and marks greater than 0 and at most 100. Topic and explanation values may be blank, but their columns must remain in the template.

## Import process
1. In Admin → Question Bank, select **Import questions**.
2. Download the Excel or CSV template.
3. Fill the template without renaming, reordering, or removing columns.
4. Upload the completed file and select **Validate file**.
5. Review valid rows, row-level errors, and duplicates.
6. Import valid rows. Invalid and duplicate rows are not imported.
7. The backend revalidates the rows and inserts all accepted questions in one database transaction.

## API endpoints
- `GET /api/v1/admin/questions/import/template.xlsx`
- `GET /api/v1/admin/questions/import/template.csv`
- `POST /api/v1/admin/questions/import/preview` (multipart field: `file`)
- `POST /api/v1/admin/questions/import/confirm` (JSON body: `{ "rows": [...] }`)

Import endpoints require an authenticated Admin account. Bulk import activity is written to the audit log.
