<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppBackLink from '../shared/ui/AppBackLink.vue'
import AppButton from '../shared/ui/AppButton.vue'
import AppCheckbox from '../shared/ui/AppCheckbox.vue'
import AppNotice from '../shared/ui/AppNotice.vue'
import AppOption from '../shared/ui/AppOption.vue'
import AppProgress from '../shared/ui/AppProgress.vue'
import AppSelect from '../shared/ui/AppSelect.vue'
import AppTextField from '../shared/ui/AppTextField.vue'
import { useResourceCatalog } from '../modules/resources'
import { taskStateKeys } from '../modules/tasks'
import { useWindowsTools } from '../modules/windowsTools'

const { t } = useI18n()
const model = useWindowsTools()
const resources = useResourceCatalog()

// Image Creation mode: offline local image vs online UUP
const sourceMode = ref<'offline' | 'uup'>('offline')
const sourcePath = ref('')
const outputPath = ref('')
const imageIndex = ref('1')
const sizeMib = ref('32768')
const diskFormat = ref<'qcow2' | 'raw'>('qcow2')
const uupArch = ref<'arm64' | 'amd64'>('arm64')
const uupQuery = ref('')
const uupCatalogBuild = ref('')
const uupLanguage = ref('zh-cn')
const uupEdition = ref('professional')
const uupOutputKind = ref<'disk' | 'iso'>('disk')
const uupOutputPath = ref('')
const uupSizeMib = ref('40960')

// Offline Windows Disk Servicing state
const selectedDiskId = ref('')
const driverPath = ref('')
const driverRecurse = ref(true)
const driverStageOnly = ref(false)
const certPath = ref('')
const certStore = ref<'ROOT' | 'CA' | 'TrustedPublisher' | 'TrustedPeople' | 'Disallowed'>('ROOT')
const bcdObject = ref('{default}')
const bcdElement = ref('testsigning')
const bcdValue = ref('on')
const unattendPath = ref('')

onMounted(() => {
  model.activate()
  if (resources.disks.supported.value) void resources.disks.refresh()
})
onBeforeUnmount(model.deactivate)

function inspectSource() {
  const path = sourcePath.value.trim()
  if (!path.startsWith('/')) return
  void model.run({ action: 'inspect-source', sourcePath: path })
}

function queryUup() {
  void model.run({
    action: 'uup-updates',
    architecture: uupArch.value,
    ...(uupQuery.value.trim() ? { query: uupQuery.value.trim() } : {}),
    limit: 10,
  })
}

function buildFromUup() {
  const out = uupOutputPath.value.trim()
  const lang = uupLanguage.value.trim()
  const ed = uupEdition.value.trim()
  if (!out.startsWith('/') || !lang || !ed) return
  const size = Number(uupSizeMib.value)
  void model.run({
    action: 'uup-build',
    architecture: uupArch.value,
    ...(uupCatalogBuild.value.trim() ? { catalogBuild: uupCatalogBuild.value.trim() } : {}),
    language: lang,
    edition: ed,
    outputKind: uupOutputKind.value,
    outputPath: out,
    ...(uupOutputKind.value === 'disk' && Number.isInteger(size) && size >= 8192
      ? { sizeMib: size }
      : {}),
  })
}

function buildDisk() {
  const src = sourcePath.value.trim()
  const out = outputPath.value.trim()
  const idx = Number(imageIndex.value)
  const size = Number(sizeMib.value)
  if (!src.startsWith('/') || !out.startsWith('/') || !Number.isInteger(idx) || idx < 1) return
  if (!Number.isInteger(size) || size < 8192) return
  void model.run({
    action: 'build-disk',
    sourcePath: src,
    index: idx,
    outputPath: out,
    sizeMib: size,
    format: diskFormat.value,
  })
}

function inspectDisk() {
  if (!selectedDiskId.value) return
  void model.run({ action: 'inspect-disk', diskId: selectedDiskId.value })
}

function addDriver() {
  const path = driverPath.value.trim()
  if (!selectedDiskId.value || !path.startsWith('/')) return
  void model.run({
    action: 'add-driver',
    diskId: selectedDiskId.value,
    driverPath: path,
    recurse: driverRecurse.value,
    stageOnly: driverStageOnly.value,
  })
}

function addCertificate() {
  const path = certPath.value.trim()
  if (!selectedDiskId.value || !path.startsWith('/')) return
  void model.run({
    action: 'add-certificate',
    diskId: selectedDiskId.value,
    certPath: path,
    stores: [certStore.value],
  })
}

function setBcd() {
  if (!selectedDiskId.value || !bcdObject.value.trim() || !bcdElement.value.trim()) return
  void model.run({
    action: 'bcd-set',
    diskId: selectedDiskId.value,
    object: bcdObject.value.trim(),
    element: bcdElement.value.trim(),
    value: bcdValue.value.trim(),
  })
}

function setUnattend() {
  const path = unattendPath.value.trim()
  if (!selectedDiskId.value || !path.startsWith('/')) return
  void model.run({
    action: 'set-unattend',
    diskId: selectedDiskId.value,
    unattendPath: path,
  })
}

function resetSpecialize() {
  if (!selectedDiskId.value) return
  void model.run({ action: 'reset-specialize', diskId: selectedDiskId.value })
}
</script>

<template>
  <div class="windows-tools-page" data-testid="windows-tools-page">
    <AppBackLink to="/more">{{ t('navMore') }}</AppBackLink>
    <h1>{{ t('windowsToolsTitle') }}</h1>
    <p class="subtitle">{{ t('windowsToolsSubtitle') }}</p>

    <AppNotice
      v-if="!model.supported.value"
      tone="warning"
      :title="t('settingsCapabilityUnavailable')"
    />

    <template v-else>
      <section v-if="model.entry.value" class="status-card" data-testid="windows-tools-status">
        <AppProgress
          v-if="model.pending.value"
          :label="model.entry.value.task?.phase || t('loading')"
          :value="model.percent.value"
        />
        <p v-if="model.entry.value.task" role="status">
          {{ t(taskStateKeys[model.entry.value.task.state]) }}
          <template v-if="model.lastResult.value?.message">
            · {{ model.lastResult.value.message }}
          </template>
        </p>
        <div v-if="model.pending.value" class="actions">
          <AppButton
            data-testid="windows-query-status"
            :disabled="model.checking.value || model.entry.value.state === 'posting'"
            @click="model.reconcile"
          >
            {{ t('queryStatus') }}
          </AppButton>
        </div>
        <AppNotice v-if="model.problem.value" tone="error" :title="t(model.problem.value.titleKey)">
          <p>
            {{
              (
                model.entry.value?.task?.windowsResult?.payload as
                  | { errorCode?: string }
                  | undefined
              )?.errorCode === 'missing_gpt_header'
                ? t('windowsToolsErrMissingGpt')
                : t(model.problem.value.descriptionKey)
            }}
          </p>
        </AppNotice>
      </section>

      <section class="panel" data-testid="windows-install-section">
        <h2>{{ t('windowsToolsInstallHeading') }}</h2>
        <div class="field-grid">
          <AppSelect
            v-model="sourceMode"
            :label="t('windowsToolsSourceMode')"
            data-testid="windows-source-mode"
          >
            <AppOption value="offline">{{ t('windowsToolsSourceModeOffline') }}</AppOption>
            <AppOption value="uup">{{ t('windowsToolsSourceModeUup') }}</AppOption>
          </AppSelect>
        </div>

        <template v-if="sourceMode === 'offline'">
          <div class="field-grid">
            <AppTextField
              v-model="sourcePath"
              :label="t('windowsToolsSourcePath')"
              data-testid="windows-source-path"
            />
            <AppTextField
              v-model="outputPath"
              :label="t('windowsToolsOutputPath')"
              data-testid="windows-output-path"
            />
            <AppTextField v-model="imageIndex" :label="t('windowsToolsImageIndex')" type="number" />
            <AppTextField v-model="sizeMib" :label="t('windowsToolsSizeMib')" type="number" />
            <AppSelect v-model="diskFormat" :label="t('windowsToolsDiskFormat')">
              <AppOption value="qcow2">QCOW2 v3</AppOption>
              <AppOption value="raw">RAW</AppOption>
            </AppSelect>
          </div>
          <div class="actions">
            <AppButton
              data-testid="windows-inspect-source"
              :disabled="model.pending.value || !sourcePath.trim().startsWith('/')"
              @click="inspectSource"
            >
              {{ t('windowsToolsInspectSource') }}
            </AppButton>
            <AppButton
              tone="primary"
              data-testid="windows-build-disk"
              :disabled="
                model.pending.value ||
                !sourcePath.trim().startsWith('/') ||
                !outputPath.trim().startsWith('/')
              "
              @click="buildDisk"
            >
              {{ t('windowsToolsBuildDisk') }}
            </AppButton>
          </div>

          <div v-if="model.sourceInfo.value" class="result-box" data-testid="windows-source-result">
            <h3>
              {{ model.sourceInfo.value.source }} ({{ model.sourceInfo.value.compression }}) ·
              {{ model.sourceInfo.value.member }}
            </h3>
            <ul>
              <li v-for="img in model.sourceInfo.value.images" :key="img.index">
                <strong>#{{ img.index }}</strong> {{ img.name }} ({{ img.edition }} ·
                {{ img.arch }} · {{ img.language }} · {{ img.build }})
              </li>
            </ul>
          </div>
        </template>

        <template v-else>
          <div class="field-grid" data-testid="windows-uup-section">
            <AppSelect v-model="uupArch" :label="t('windowsToolsArchitecture')">
              <AppOption value="arm64">ARM64</AppOption>
              <AppOption value="amd64">AMD64 (x64)</AppOption>
            </AppSelect>
            <AppTextField v-model="uupQuery" :label="t('windowsToolsUupQuery')" />
            <AppTextField v-model="uupCatalogBuild" :label="t('windowsToolsUupBuild')" />
            <AppTextField v-model="uupLanguage" :label="t('windowsToolsUupLanguage')" />
            <AppTextField v-model="uupEdition" :label="t('windowsToolsUupEdition')" />
            <AppSelect v-model="uupOutputKind" :label="t('windowsToolsUupOutputKind')">
              <AppOption value="disk">{{ t('windowsToolsUupOutputDisk') }}</AppOption>
              <AppOption value="iso">{{ t('windowsToolsUupOutputIso') }}</AppOption>
            </AppSelect>
            <AppTextField v-model="uupOutputPath" :label="t('windowsToolsOutputPath')" />
            <AppTextField
              v-if="uupOutputKind === 'disk'"
              v-model="uupSizeMib"
              :label="t('windowsToolsSizeMib')"
              type="number"
            />
          </div>
          <p class="subtitle">{{ t('windowsToolsUupCacheHint') }}</p>
          <div class="actions">
            <AppButton
              data-testid="windows-uup-search"
              :disabled="model.pending.value"
              @click="queryUup"
            >
              {{ t('windowsToolsUupSearch') }}
            </AppButton>
            <AppButton
              tone="primary"
              data-testid="windows-uup-build"
              :disabled="model.pending.value || !uupOutputPath.trim().startsWith('/')"
              @click="buildFromUup"
            >
              {{ t('windowsToolsUupStart') }}
            </AppButton>
          </div>
          <div v-if="model.uupCatalog.value" class="result-box" data-testid="windows-uup-result">
            <ul>
              <li v-for="item in model.uupCatalog.value.items" :key="item.id">
                <strong>{{ item.build }}</strong> · {{ item.title }} ({{ item.architecture }})
              </li>
            </ul>
          </div>
        </template>
      </section>

      <section class="panel" data-testid="windows-servicing-section">
        <h2>{{ t('windowsToolsServicingHeading') }}</h2>
        <div class="field-grid">
          <AppSelect
            v-model="selectedDiskId"
            :label="t('windowsToolsTargetDisk')"
            data-testid="windows-target-disk"
          >
            <AppOption v-for="disk in resources.disks.items.value" :key="disk.id" :value="disk.id">
              {{ disk.name }} ({{ disk.format }})
            </AppOption>
          </AppSelect>
        </div>
        <div class="actions">
          <AppButton
            data-testid="windows-inspect-disk"
            :disabled="model.pending.value || !selectedDiskId"
            @click="inspectDisk"
          >
            {{ t('windowsToolsInspectDisk') }}
          </AppButton>
          <AppButton
            data-testid="windows-reset-specialize"
            :disabled="model.pending.value || !selectedDiskId"
            @click="resetSpecialize"
          >
            {{ t('windowsToolsResetSpecialize') }}
          </AppButton>
        </div>

        <div v-if="model.diskInspection.value" class="result-box" data-testid="windows-disk-result">
          <h3>
            {{ model.diskInspection.value.productName }}
            {{ model.diskInspection.value.displayVersion }} ({{
              model.diskInspection.value.version
            }})
          </h3>
          <p>
            {{
              t('windowsToolsDriversCount', { count: model.diskInspection.value.drivers.length })
            }}
          </p>
          <ul>
            <li
              v-for="drv in model.diskInspection.value.drivers.slice(0, 12)"
              :key="drv.publishedName"
            >
              {{ drv.publishedName }} · {{ drv.originalFileName }} ({{ drv.provider }}
              {{ drv.version }})
            </li>
          </ul>
          <p>
            {{ t('windowsToolsBcdCount', { count: model.diskInspection.value.bcdObjects.length }) }}
          </p>
        </div>

        <div class="subpanel">
          <h3>{{ t('windowsToolsDriverHeading') }}</h3>
          <AppTextField v-model="driverPath" :label="t('windowsToolsDriverPath')" />
          <div class="checks">
            <AppCheckbox v-model="driverRecurse">{{ t('windowsToolsDriverRecurse') }}</AppCheckbox>
            <AppCheckbox v-model="driverStageOnly">{{
              t('windowsToolsDriverStageOnly')
            }}</AppCheckbox>
          </div>
          <AppButton
            :disabled="model.pending.value || !selectedDiskId || !driverPath.trim().startsWith('/')"
            @click="addDriver"
          >
            {{ t('windowsToolsAddDriver') }}
          </AppButton>
        </div>

        <div class="subpanel">
          <h3>{{ t('windowsToolsCertHeading') }}</h3>
          <div class="field-grid">
            <AppTextField v-model="certPath" :label="t('windowsToolsCertPath')" />
            <AppSelect v-model="certStore" :label="t('windowsToolsCertStore')">
              <AppOption value="ROOT">ROOT</AppOption>
              <AppOption value="TrustedPublisher">TrustedPublisher</AppOption>
              <AppOption value="CA">CA</AppOption>
              <AppOption value="TrustedPeople">TrustedPeople</AppOption>
              <AppOption value="Disallowed">Disallowed</AppOption>
            </AppSelect>
          </div>
          <AppButton
            :disabled="model.pending.value || !selectedDiskId || !certPath.trim().startsWith('/')"
            @click="addCertificate"
          >
            {{ t('windowsToolsAddCert') }}
          </AppButton>
        </div>

        <div class="subpanel">
          <h3>{{ t('windowsToolsBcdHeading') }}</h3>
          <div class="field-grid">
            <AppTextField v-model="bcdObject" :label="t('windowsToolsBcdObject')" />
            <AppTextField v-model="bcdElement" :label="t('windowsToolsBcdElement')" />
            <AppTextField v-model="bcdValue" :label="t('windowsToolsBcdValue')" />
          </div>
          <AppButton :disabled="model.pending.value || !selectedDiskId" @click="setBcd">
            {{ t('windowsToolsBcdSet') }}
          </AppButton>
        </div>

        <div class="subpanel">
          <h3>{{ t('windowsToolsUnattendHeading') }}</h3>
          <AppTextField v-model="unattendPath" :label="t('windowsToolsUnattendPath')" />
          <AppButton
            :disabled="
              model.pending.value || !selectedDiskId || !unattendPath.trim().startsWith('/')
            "
            @click="setUnattend"
          >
            {{ t('windowsToolsSetUnattend') }}
          </AppButton>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.windows-tools-page {
  display: grid;
  gap: var(--space-4);
  min-width: 0;
  max-width: var(--app-content-width);
}
.subtitle {
  color: var(--md-sys-color-on-surface-variant);
  margin: 0;
}
.panel,
.status-card,
.subpanel {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-4);
  border-radius: var(--md-sys-shape-corner-large);
  background: var(--md-sys-color-surface-container-low);
}
.subpanel {
  background: var(--md-sys-color-surface-container);
}
.field-grid {
  display: grid;
  gap: var(--space-3);
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
}
.actions,
.checks {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  align-items: center;
}
.result-box {
  padding: var(--space-3);
  border-radius: var(--md-sys-shape-corner-medium);
  background: var(--md-sys-color-surface);
}
.result-box ul {
  margin: var(--space-2) 0 0;
  padding-left: var(--space-4);
}
</style>
