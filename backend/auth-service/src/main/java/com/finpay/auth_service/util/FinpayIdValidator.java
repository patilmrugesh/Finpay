package com.finpay.auth_service.util;

import java.security.SecureRandom;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

public final class FinpayIdValidator {

    public static final String DOMAIN = "@finpay";
    private static final Pattern LOCAL_PART_PATTERN = Pattern.compile("^[a-z0-9][a-z0-9._-]{1,22}[a-z0-9]$");
    private static final SecureRandom RANDOM = new SecureRandom();

    private static final Set<String> RESERVED_LOCAL_PARTS = Set.of(
            "admin", "administrator", "support", "system", "finpay",
            "security", "root", "help", "billing", "api",
            "noreply", "postmaster", "staff", "official", "moderator",
            "treasury", "wallet", "payments", "null", "undefined"
    );

    private FinpayIdValidator() {
    }

    public static String normalize(String raw) {
        if (raw == null) {
            throw new IllegalArgumentException("FinPay ID is required");
        }
        String trimmed = raw.trim().toLowerCase(Locale.ROOT);
        if (trimmed.isEmpty()) {
            throw new IllegalArgumentException("FinPay ID cannot be empty");
        }
        if (!trimmed.contains("@")) {
            trimmed = trimmed + DOMAIN;
        }
        return trimmed;
    }

    public static String validateAndNormalize(String raw) {
        String normalized = normalize(raw);
        if (!normalized.endsWith(DOMAIN)) {
            throw new IllegalArgumentException("FinPay ID must end with @finpay");
        }
        String localPart = normalized.substring(0, normalized.length() - DOMAIN.length());
        if (!LOCAL_PART_PATTERN.matcher(localPart).matches()) {
            throw new IllegalArgumentException(
                    "FinPay ID must be 3-24 characters using letters, numbers, '.', '_' or '-', starting and ending with a letter or number"
            );
        }
        if (RESERVED_LOCAL_PARTS.contains(localPart)) {
            throw new IllegalArgumentException("This FinPay ID is reserved and cannot be registered");
        }
        return normalized;
    }

    public static String generateFallbackFromEmail(String email) {
        String local = (email != null && email.contains("@"))
                ? email.substring(0, email.indexOf('@'))
                : "user";
        String cleaned = local.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9._-]", "");
        cleaned = cleaned.replaceAll("^[^a-z0-9]+", "");
        if (cleaned.length() > 14) {
            cleaned = cleaned.substring(0, 14);
        }
        if (cleaned.length() < 2) {
            cleaned = "user";
        }
        String suffix = Integer.toHexString(0x100000 + RANDOM.nextInt(0xEFFFFF));
        return cleaned + "_" + suffix + DOMAIN;
    }
}
