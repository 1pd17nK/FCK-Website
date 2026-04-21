<script setup>
import { computed, onMounted, ref } from "vue";
import { withBase } from "vitepress";

const isLoading = ref(true);
const errorMessage = ref("");

const apiUrl = computed(() => withBase("/api/download?format=json"));
const retryUrl = computed(() => withBase("/api/download"));

function normalizeErrorMessage(value) {
    if (!value) {
        return "解析下载链接失败";
    }

    if (typeof value === "string") {
        return value;
    }

    if (value instanceof Error && typeof value.message === "string") {
        return value.message;
    }

    if (
        typeof value === "object" &&
        "error" in value &&
        typeof value.error === "string"
    ) {
        return value.error;
    }

    if (
        typeof value === "object" &&
        "message" in value &&
        typeof value.message === "string"
    ) {
        return value.message;
    }

    try {
        return JSON.stringify(value);
    } catch {
        return "解析下载链接失败";
    }
}

async function parseApiResponse(response) {
    const contentType = response.headers.get("content-type") || "";

    if (contentType.includes("application/json")) {
        return await response.json();
    }

    const text = await response.text();
    return {
        error: text
            ? `接口返回了非 JSON 内容：${text.slice(0, 120)}`
            : "接口返回为空",
    };
}

async function startDownload() {
    isLoading.value = true;
    errorMessage.value = "";

    try {
        const response = await fetch(apiUrl.value, {
            headers: {
                accept: "application/json",
            },
        });

        const payload = await parseApiResponse(response);
        if (!response.ok || !payload.url) {
            throw new Error(normalizeErrorMessage(payload));
        }

        window.location.replace(payload.url);
    } catch (error) {
        errorMessage.value = normalizeErrorMessage(error);
    } finally {
        isLoading.value = false;
    }
}

onMounted(() => {
    startDownload();
});
</script>

<template>
    <div class="download-redirect">
        <div class="download-redirect__content">
            <p v-if="isLoading" class="download-redirect__status">
                正在解析蓝奏云下载地址，请稍候…
            </p>
            <template v-else-if="errorMessage">
                <p
                    class="download-redirect__status download-redirect__status--error"
                >
                    下载失败：{{ errorMessage }}
                </p>
                <p class="download-redirect__hint">请尝试以下方式：</p>
            </template>
            <p v-else class="download-redirect__status">
                下载已开始，如浏览器未自动下载，
            </p>
            <div class="download-redirect__actions">
                <a class="download-redirect__link" :href="retryUrl"
                    >点击此处下载</a
                >
            </div>
        </div>
    </div>
</template>

<style scoped>
.download-redirect {
    max-width: 768px;
    margin: 0 auto;
    padding: 48px 24px;
}

.download-redirect__content {
    padding: 32px;
    border: 1px solid var(--vp-c-divider);
    border-radius: 12px;
    background: var(--vp-c-bg-soft);
}

.download-redirect__status {
    margin: 0;
    font-size: 15px;
    line-height: 1.7;
    color: var(--vp-c-text-1);
}

.download-redirect__status--error {
    color: var(--vp-c-danger-1);
}

.download-redirect__hint {
    margin: 8px 0 0;
    font-size: 14px;
    color: var(--vp-c-text-2);
}

.download-redirect__actions {
    margin-top: 16px;
}

.download-redirect__link {
    display: inline-flex;
    align-items: center;
    color: var(--vp-c-brand-1);
    font-size: 15px;
    font-weight: 500;
    text-decoration: underline;
    text-underline-offset: 3px;
}

.download-redirect__link:hover {
    color: var(--vp-c-brand-2);
}
</style>
