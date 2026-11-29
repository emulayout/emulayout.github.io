<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		/** `id` of the dialog title element (`aria-labelledby` target). */
		titleId: string;
		/** Dialog title text. */
		title?: string;
		onClose: () => void;
		/** Extra classes on the title heading. */
		titleClass?: string;
		/** Optional native tooltip, used only when a title can be visually truncated. */
		titleTooltip?: string;
		/** Optional trailing content before the close button. */
		actions?: Snippet;
		/** Bottom border under the title. Omitted by default. */
		divider?: boolean;
	}

	let {
		titleId,
		title = '',
		onClose,
		titleClass = '',
		titleTooltip,
		actions,
		divider = false
	}: Props = $props();
</script>

<div
	class={[
		'modal-header flex items-center justify-between gap-3 px-6',
		divider ? 'border-b py-4' : 'pt-5 pb-2'
	]}
	style={divider ? 'border-color: var(--border);' : undefined}
>
	<h2
		id={titleId}
		class="text-lg font-semibold tracking-tight min-w-0 {titleClass}"
		style="color: var(--text-primary);"
		title={titleTooltip}
	>
		{title}
	</h2>
	{#if actions}
		{@render actions()}
	{/if}
	<button
		type="button"
		onclick={onClose}
		class="modal-close-button flex size-8 shrink-0 items-center justify-center rounded-full transition-colors"
		aria-label="Close"
	>
		<svg
			class="size-5"
			fill="none"
			viewBox="0 0 24 24"
			stroke="currentColor"
			stroke-width="2"
			aria-hidden="true"
		>
			<path d="M18 6L6 18M6 6l12 12" />
		</svg>
	</button>
</div>

<style>
	.modal-close-button {
		color: var(--text-secondary);
	}

	.modal-close-button:hover {
		background-color: color-mix(in srgb, var(--text-secondary) 12%, transparent);
		color: var(--text-primary);
	}

	.modal-close-button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
</style>
