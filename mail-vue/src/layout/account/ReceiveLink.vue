<template>
  <el-dialog v-model="visible" :title="t('receiveLink')" :close-on-click-modal="false"
             :show-close="!saving" :close-on-press-escape="!saving" @closed="emit('close')">
    <div class="link-form">
      <strong>{{ account.email }}</strong>
      <p>{{ t('linkNotice') }}</p>
      <el-segmented v-model="mode" :disabled="busy" block
                    :options="[{label: t('linkCode'), value: 'code'}, {label: t('linkMail'), value: 'mail'}]" />
      <p v-if="active" class="status">
        {{ t(active.mode === 'code' ? 'linkCode' : 'linkMail') }} ·
        {{ active.expiresAt === null ? t('linkPermanent') : t('linkExpires', {time: new Date(active.expiresAt * 1000).toLocaleTimeString()}) }}
      </p>
      <template v-if="url">
        <el-input type="textarea" readonly :rows="3" :model-value="url" />
        <div class="actions">
          <el-button type="primary" @click="copy">{{ t('copy') }}</el-button>
          <a :href="url" target="_blank" rel="noopener noreferrer">{{ t('linkOpen') }}</a>
        </div>
      </template>
      <p v-else-if="active">{{ t('linkHidden') }}</p>
      <div class="actions">
        <el-button :type="url ? 'default' : 'primary'" :loading="busy" @click="save(false)">
          {{ t(active ? 'linkReplace' : 'linkCreate') }}
        </el-button>
        <el-button v-if="active" type="danger" plain :disabled="busy" @click="save(true)">{{ t('linkRevoke') }}</el-button>
      </div>
    </div>
  </el-dialog>
</template>

<script setup>
import {computed, onMounted, onUnmounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {receiveUrl} from '@/utils/mailbox-batch.js'
import {createReceiveLink, getReceiveLink, revokeReceiveLink} from '@/request/account.js'

const {t} = useI18n()
const {account} = defineProps({account: {type: Object, required: true}})
const emit = defineEmits(['close'])
const visible = ref(true)
const saving = ref(false)
const loading = ref(true)
const busy = computed(() => saving.value || loading.value)
const active = ref(null)
const mode = ref('code')
const url = computed(() => {
  if (!active.value?.token) return ''
  return receiveUrl(active.value.token)
})
let timer

function showLink(link) {
  clearTimeout(timer)
  active.value = link
  if (!link) return
  mode.value = link.mode
  if (link.expiresAt === null) return
  timer = setTimeout(() => { active.value = null }, Math.max(0, link.expiresAt * 1000 - Date.now()))
}

onMounted(async () => {
  try {
    showLink(await getReceiveLink(account.accountId))
  } catch {
    visible.value = false
  } finally {
    loading.value = false
  }
})
onUnmounted(() => clearTimeout(timer))

async function save(revoke) {
  if (busy.value) return
  saving.value = true
  try {
    if (revoke) {
      await revokeReceiveLink(account.accountId)
      showLink(null)
      ElMessage.success(t('linkRevoked'))
    } else {
      showLink(await createReceiveLink(account.accountId, mode.value))
    }
  } catch {
    // API errors are displayed by the request interceptor.
  } finally {
    saving.value = false
  }
}

async function copy() {
  try {
    await navigator.clipboard.writeText(url.value)
    ElMessage.success(t('copySuccessMsg'))
  } catch {
    ElMessage.error(t('copyFailMsg'))
  }
}
</script>

<style scoped>
.link-form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; overflow-wrap: anywhere; }
p { margin: 0; line-height: 1.55; color: var(--el-text-color-secondary); }
.status { color: var(--el-color-success); }
.actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.actions .el-button { margin: 0; }
a { color: var(--el-color-primary); }
</style>
