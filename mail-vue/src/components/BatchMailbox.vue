<template>
  <div class="batch-mailbox">
    <template v-if="!started">
      <p>{{ t(roles ? 'batchUsersHint' : 'batchAddressesHint') }}</p>
      <el-form label-position="top" @submit.prevent>
        <el-form-item :label="t('batchRule')">
          <el-select v-model="form.rule">
            <el-option v-for="rule in rules" :key="rule" :value="rule" :label="t('batchRules.' + rule)" />
          </el-select>
        </el-form-item>
        <el-form-item :label="t('batchCount')">
          <el-input-number v-model="form.count" :min="1" :max="MAX_MAILBOX_COUNT" :precision="0" controls-position="right" />
        </el-form-item>
        <el-form-item v-if="form.rule === 'custom'" class="wide" :label="t('batchTemplate')">
          <el-input v-model.trim="form.template" maxlength="256" />
          <div class="tokens">
            <el-button v-for="part in tokens" :key="part.value" size="small" @click="form.template += part.value">
              {{ t('batchRules.' + part.type) }} {{ part.value }}
            </el-button>
          </div>
          <p>{{ t('batchTemplateHelp') }}</p>
        </el-form-item>
        <el-form-item v-else :label="t('batchPrefix')">
          <el-input v-model.trim="form.prefix" maxlength="63" placeholder="team" />
        </el-form-item>
        <el-form-item :label="t('domain')">
          <el-select v-model="form.suffix">
            <el-option v-for="domain in settingStore.domainList" :key="domain" :value="domain" />
          </el-select>
        </el-form-item>
        <template v-if="form.rule === 'sequence' || form.rule === 'custom'">
          <el-form-item v-if="form.rule === 'sequence' || form.template.includes('{seq:')" :label="t('batchStart')">
            <el-input-number v-model="form.start" :min="0" :max="999999999" :precision="0" controls-position="right" />
          </el-form-item>
          <el-form-item v-if="form.rule === 'sequence'" :label="t('batchWidth')">
            <el-input-number v-model="form.width" :min="1" :max="10" :precision="0" controls-position="right" />
          </el-form-item>
        </template>
        <el-form-item v-else :label="t('batchLength')">
          <el-input-number v-model="form.length" :min="4" :max="32" :precision="0" controls-position="right" />
        </el-form-item>
        <template v-if="roles">
          <el-form-item class="wide" :label="t('perm')">
            <el-select v-model="role">
              <el-option v-for="item in roles" :key="item.roleId" :label="item.name" :value="item.roleId" />
            </el-select>
          </el-form-item>
          <el-form-item class="wide" :label="t('password')">
            <el-radio-group v-model="random">
              <el-radio :value="true">{{ t('batchRandomPwd') }}</el-radio>
              <el-radio :value="false">{{ t('batchSharedPwd') }}</el-radio>
            </el-radio-group>
            <el-input v-if="!random" v-model="password" type="password" autocomplete="new-password"
                      maxlength="30" show-password :placeholder="t('batchPwdHint')" />
          </el-form-item>
        </template>
        <el-checkbox class="wide" v-model="withLinks">{{ t('batchWithLinks') }}</el-checkbox>
        <template v-if="withLinks">
          <el-select class="wide" v-model="mode" :aria-label="t('receiveLink')">
            <el-option value="code" :label="t('linkCode')" />
            <el-option value="mail" :label="t('linkMail')" />
          </el-select>
          <p class="wide">{{ t('batchLinkNotice') }}</p>
        </template>
      </el-form>
      <div v-if="addresses.length" class="preview">
        <strong>{{ t('batchPreview', {n: addresses.length}) }}</strong>
        <div>{{ addresses.join('\n') }}</div>
      </div>
      <p v-else class="error">{{ t(form.rule === 'custom' ? 'batchTemplateInvalid' : 'batchInvalid') }}</p>
      <el-button type="primary" :disabled="!addresses.length" @click="run">{{ t('batchCreate') }}</el-button>
    </template>
    <template v-else>
      <el-progress :percentage="Math.floor(processed * 100 / addresses.length)" />
      <strong aria-live="polite">{{ t('batchSummary', {n: created.length, skipped: skipped.length, total: addresses.length}) }}</strong>
      <p v-if="error" class="error">{{ error }}</p>
      <template v-if="!busy && created.length">
        <p v-if="roles">{{ t('batchSaveHint') }}</p>
        <el-input type="textarea" readonly :rows="5" :model-value="output" />
        <el-button @click="copy(output)">{{ t('copy') }}</el-button>
        <template v-if="withLinks">
          <p v-if="missing.length" class="error">{{ t('batchLinksMissing', {n: missing.length}) }}</p>
          <el-button v-if="missing.length && !roles" @click="retryLinks">{{ t('batchRetryLinks') }}</el-button>
          <template v-if="validLinks.length">
            <strong>{{ t('batchLinksReady', {n: validLinks.length}) }}</strong>
            <el-input type="textarea" readonly :rows="3" :model-value="linkOutput" />
            <div class="export-actions">
              <el-button @click="copy(linkOutput)">{{ t('batchCopyLinks') }}</el-button>
              <el-button type="primary" @click="downloadLinks">{{ t('batchExportLinks') }}</el-button>
            </div>
          </template>
        </template>
      </template>
      <details v-if="!busy && skipped.length">
        <summary>{{ t('batchSkipped') }} ({{ skipped.length }})</summary>
        <div class="preview">{{ skipped.join('\n') }}</div>
      </details>
      <el-button v-if="busy" @click="stop = true" :disabled="stop">{{ t('batchStop') }}</el-button>
      <el-button v-if="!busy && processed < addresses.length" type="primary" @click="run">{{ t('batchContinue') }}</el-button>
      <el-button v-if="!busy" @click="reset">{{ t('batchAgain') }}</el-button>
    </template>
  </div>
</template>

<script setup>
import {computed, reactive, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useSettingStore} from '@/store/setting.js'
import {accountBatchAdd, createReceiveLink} from '@/request/account.js'
import {formatLinkExport, generateAddresses, randomPassword, runUserBatches, MAX_MAILBOX_COUNT, USER_REQUEST_SIZE} from '@/utils/mailbox-batch.js'
import {userBatchAdd} from '@/request/user.js'

const props = defineProps({roles: Array, createAddress: Function})
const busy = defineModel('busy', {type: Boolean, required: true})
const emit = defineEmits(['created'])
const {t} = useI18n()
const settingStore = useSettingStore()
const rules = ['sequence', 'mixed', 'letters', 'digits', 'custom']
const tokens = [
  {type: 'sequence', value: '{seq:4}'}, {type: 'letters', value: '{letters:3}'},
  {type: 'digits', value: '{digits:4}'}, {type: 'mixed', value: '{mixed:6}'}
]
const form = reactive({
  rule: 'sequence', template: 'shop-{seq:4}-{letters:3}', prefix: 'team', suffix: settingStore.domainList[0],
  count: 5, start: 1, width: 3, length: 8
})
const role = ref()
const random = ref(true)
const password = ref('')
const addresses = ref([])
const started = ref(false)
const stop = ref(false)
const error = ref('')
const created = ref([])
const skipped = ref([])
const processed = computed(() => created.value.length + skipped.value.length)
const output = computed(() => created.value.map(row => row.password ? row.email + '\t' + row.password : row.email).join('\n'))
const withLinks = ref(false)
const mode = ref('code')
const missing = computed(() => created.value.filter(row => !row.token))
const validLinks = computed(() => created.value.filter(row => row.token))
const linkOutput = computed(() => formatLinkExport(validLinks.value))
let pendingUsers = []

function reset() {
  started.value = false
  pendingUsers = []
  created.value = []
  skipped.value = []
  password.value = ''
  error.value = ''
  addresses.value = generateAddresses(form)
}

watch(form, () => { addresses.value = generateAddresses(form) }, {immediate: true})

async function run() {
  if (busy.value || !addresses.value.length) return
  if (!props.roles && addresses.value.some(email => email.indexOf('@') < settingStore.settings.minEmailPrefix)) {
    return ElMessage.warning(t('minEmailPrefix', {msg: settingStore.settings.minEmailPrefix}))
  }
  if (props.roles) {
    if (!role.value) return ElMessage.warning(t('emptyRole'))
    if (!random.value && password.value.length < 6) return ElMessage.warning(t('batchPwdHint'))
  }
  const before = created.value.length
  busy.value = true
  started.value = true
  stop.value = false
  error.value = ''
  const options = withLinks.value ? {mode: mode.value} : undefined
  try {
    if (props.roles) {
      if (!pendingUsers.length) {
        for (let i = 0; i < addresses.value.length; i += USER_REQUEST_SIZE) {
          pendingUsers.push(addresses.value.slice(i, i + USER_REQUEST_SIZE).map(email => ({email})))
        }
      }
      await runUserBatches(pendingUsers, async chunk => {
        for (const row of chunk) row.password ??= random.value ? randomPassword() : password.value
        const result = await userBatchAdd(role.value, chunk, options)
        const saved = new Set(result.created)
        const links = new Map(result.links?.map(link => [link.email, link]))
        for (const row of chunk) {
          if (saved.has(row.email)) created.value.push({...row, ...links.get(row.email)})
          else skipped.value.push(row.email)
        }
      }, () => stop.value)
    } else {
      let bulk = settingStore.settings.addEmailVerify === 1
      while (!stop.value && processed.value < addresses.value.length) {
        if (bulk) {
          const offset = processed.value
          const list = addresses.value.slice(offset, offset + USER_REQUEST_SIZE)
          const result = await accountBatchAdd(list, options)
          if (result.single) {
            bulk = false
            continue
          }
          created.value.push(...result.created)
          skipped.value.push(...result.skipped)
          if (result.limitReached) {
            error.value = result.limitReached
            break
          }
          continue
        }
        const email = addresses.value[processed.value]
        try {
          // Each address gets its own quota and Turnstile checks.
          const account = await props.createAddress(email)
          if (!account) break
          created.value.push({email, accountId: account.accountId})
        } catch (err) {
          if (err.code !== 409) throw err
          skipped.value.push(email)
          continue
        }
        if (withLinks.value) await issueLink(created.value.at(-1))
      }
    }
  } catch (err) {
    error.value = err.message || t('reqFailErrorMsg')
  } finally {
    if (props.roles && addresses.value.length > USER_REQUEST_SIZE) {
      const order = new Map(addresses.value.map((email, i) => [email, i]))
      created.value.sort((a, b) => order.get(a.email) - order.get(b.email))
      skipped.value.sort((a, b) => order.get(a) - order.get(b))
    }
    busy.value = false
    if (created.value.length > before) emit('created')
  }
}

async function issueLink(row) {
  const {token} = await createReceiveLink(row.accountId, mode.value)
  row.token = token
}

async function retryLinks() {
  if (busy.value) return
  busy.value = true
  stop.value = false
  error.value = ''
  try {
    for (const row of missing.value) {
      if (stop.value) break
      await issueLink(row)
    }
  } catch (err) {
    error.value = err.message || t('reqFailErrorMsg')
  } finally {
    busy.value = false
  }
}

function downloadLinks() {
  const anchor = document.createElement('a')
  anchor.href = URL.createObjectURL(new Blob([linkOutput.value], {type: 'text/plain;charset=utf-8'}))
  anchor.download = 'mail-links-' + Date.now() + '.txt'
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1000)
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success(t('copySuccessMsg'))
  } catch {
    ElMessage.error(t('copyFailMsg'))
  }
}
</script>

<style scoped>
.batch-mailbox {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  overflow-wrap: anywhere;
}
.el-form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 14px;
}
.tokens { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
.tokens .el-button { margin: 0; }
.export-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.export-actions .el-button { flex: 1; margin: 0; }
.wide { grid-column: 1 / -1; }
.el-form-item, .el-button, p { margin: 0; }
.el-input-number { width: 100%; }
p { color: var(--el-text-color-secondary); line-height: 1.5; }
.error { color: var(--el-color-danger); }
.preview {
  max-height: 140px;
  overflow: auto;
  padding: 10px 12px;
  background: var(--el-fill-color-light);
  border-radius: 6px;
  white-space: pre-line;
  line-height: 1.6;
}
summary { cursor: pointer; }
</style>
