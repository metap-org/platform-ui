import { FileUpload } from "@metap/ui";
import { useTranslation } from "react-i18next";

/** Takes one file of a spreadsheet and gives its text, for `readCsv`. */
export function CsvUpload({
  hint,
  disabled,
  onFile,
}: {
  /** Which columns the file needs. */
  hint: string;
  disabled?: boolean;
  onFile: (content: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <FileUpload
      accept=".csv,.txt,.tsv"
      prompt={t("import.choose")}
      dropPrompt={t("import.drop")}
      rejectionText={() => t("import.notCsv")}
      helperText={hint}
      disabled={disabled}
      value={[]}
      onFilesChange={([file]) => {
        if (file) void file.text().then(onFile);
      }}
    />
  );
}
