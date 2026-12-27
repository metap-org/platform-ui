import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

/** Whether to put the cursor into the first field: on a phone that would open the keyboard over the page. */
export function mayFocusFirst() {
  return typeof window !== "undefined" && !!window.matchMedia?.("(pointer: fine)").matches;
}

/** What the browser finds wrong in a form, below each field and in the language of the page. The
 *  bubble of the browser speaks the language of the browser and covers what is below the field.
 *  Each field needs a `name`; the `title` of a field says what its `pattern` wants. */
export function useFieldErrors() {
  const { t } = useTranslation();
  const [errors, setErrors] = useState<Record<string, string>>({});
  return {
    errors,
    formProps: {
      onInvalidCapture: (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const field = event.target as HTMLInputElement;
        if (field.form?.querySelector("input:invalid") === field) field.focus();
        const { validity } = field;
        const text = validity.valueMissing
          ? t("login.fieldMissing")
          : validity.tooShort
            ? t("account.passwordPolicy", { count: field.minLength })
            : validity.typeMismatch
              ? t("login.fieldNoEmail")
              : field.title || field.validationMessage;
        setErrors((now) => ({ ...now, [field.name]: text }));
      },
      // Not in the capture phase: that renders before the field has kept what was typed, which is lost then.
      onInput: (event: FormEvent<HTMLFormElement>) => {
        const { name } = event.target as HTMLInputElement;
        setErrors(({ [name]: _fixed, ...rest }) => rest);
      },
    },
  };
}
