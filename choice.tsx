// An accessible Elanor dropdown with a visible field label.
import { Dropdown } from "@earendil-works/elanor-react";
import styles from "./bases.module.css";

export type ChoiceItem = { readonly value: string; readonly label: string };

/** Pick a single value without giving the dropdown an editable free-text state. */
export function Choice({
	label,
	value,
	items,
	onPick,
	disabled,
	layout,
}: {
	readonly label: string;
	readonly value: string;
	readonly items: readonly ChoiceItem[];
	readonly onPick: (value: string) => void;
	readonly disabled?: boolean;
	readonly layout?: "toolbar";
}) {
	return (
		<Dropdown.Root<string>
			items={items}
			value={value}
			onValueChange={(next) => {
				if (next !== null) onPick(next);
			}}
			disabled={disabled ?? false}
		>
			{layout !== "toolbar" && <Dropdown.Label>{label}</Dropdown.Label>}
			<Dropdown.Trigger
				density={layout === "toolbar" ? "compact" : undefined}
				aria-label={layout === "toolbar" ? label : undefined}
				className={layout === "toolbar" ? styles.choice : undefined}
			>
				<Dropdown.Value />
				<Dropdown.Icon />
			</Dropdown.Trigger>
			<Dropdown.Portal>
				<Dropdown.Positioner>
					<Dropdown.Popup>
						<Dropdown.List>
							{items.map(({ value, label }) => (
								<Dropdown.Item key={value} value={value}>
									<Dropdown.ItemIndicator />
									<Dropdown.ItemText>{label}</Dropdown.ItemText>
								</Dropdown.Item>
							))}
						</Dropdown.List>
					</Dropdown.Popup>
				</Dropdown.Positioner>
			</Dropdown.Portal>
		</Dropdown.Root>
	);
}
