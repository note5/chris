<!-- A text field with its label above. Everything else is passed on to Quasar's input. -->
<template>
  <div class="field" :class="$attrs.class">
    <label :for="id">{{ label }}</label>
    <q-input ref="input" dense outlined v-bind="{ ...$attrs, class: '' }" :for="id" />
  </div>
</template>

<script setup>
import { ref, useId } from 'vue';

defineOptions({ inheritAttrs: false });
defineProps({ label: { type: String, required: true } });
const id = useId(), input = ref();
defineExpose({ getNativeElement: () => input.value.getNativeElement() });
</script>

<style>
.field > label { display: block; margin-bottom: 5px; font-size: 14px; }
</style>
