import { useMemo } from "react";
import { defaultLocale, isLocale, type Locale } from "./ui";
import { createI18n } from "./utils";

interface UseI18nOptions {
	locale?: string;
}

function getLocaleFromBrowser(): Locale {
	if (typeof document !== "undefined") {
		const htmlLang = document.documentElement.lang;
		if (isLocale(htmlLang)) {
			return htmlLang;
		}

		const htmlBaseLang = htmlLang.split("-")[0];
		if (isLocale(htmlBaseLang)) {
			return htmlBaseLang;
		}
	}

	if (typeof window !== "undefined") {
		const pathLang = window.location.pathname.split("/")[1] ?? "";
		if (isLocale(pathLang)) {
			return pathLang;
		}
	}

	return defaultLocale;
}

function resolveLocale(locale?: string): Locale {
	if (locale && isLocale(locale)) {
		return locale;
	}

	return getLocaleFromBrowser();
}

export function useI18n(options: UseI18nOptions = {}) {
	const locale = resolveLocale(options.locale);

	return useMemo(() => createI18n(locale), [locale]);
}
