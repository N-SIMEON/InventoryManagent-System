'use client';
import { useState } from 'react';
import { categories, units } from '@/lib/procurement';
import {
	Button,
	Card,
	Table,
	EmptyState,
	SlideOver,
	Field,
	Input,
	PageHeader,
	Breadcrumbs,
	SkeletonRows,
	Banner,
	Icon,
	useAsync,
	Toast,
	ConfirmDialog,
} from '@/components/ui';

const blank = { name: '', extra: '' };

export default function CategoriesPage() {
	const [toast, setToast] = useState({ message: '', tone: 'green' });
	const showToast = (message: string, tone = 'green') =>
		setToast({ message, tone });

	return (
		<div className="max-w-5xl mx-auto">
			<Breadcrumbs items={['Catalog & Stock', 'Categories & Units']} />
			<PageHeader
				title="Categories & Units"
				desc="Group your products, and choose how you count them."
			/>

			{/* The same component is used twice, with different settings */}
			<div className="grid lg:grid-cols-2 gap-5 items-start">
				<ListCard
					title="Categories"
					word="category"
					api={categories}
					extraKey="description"
					extraLabel="Description"
					extraRequired={false}
					nameExample="Drinks"
					extraExample="Soda, juice and water"
					deleteWarning="Products in this category are kept, but they will have no category."
					showToast={showToast}
				/>
				<ListCard
					title="Units"
					word="unit"
					api={units}
					extraKey="abbreviation"
					extraLabel="Short name"
					extraRequired={true}
					nameExample="Piece"
					extraExample="pcs"
					deleteWarning="Its conversions are deleted too. A unit that a product uses cannot be deleted."
					showToast={showToast}
				/>
			</div>

			<Toast
				message={toast.message}
				tone={toast.tone}
				onClose={() => setToast({ ...toast, message: '' })}
			/>
		</div>
	);
}

// One card with a list, an add/edit form and a delete button.
// "extra" is the second field: description for categories, short name for units.
function ListCard({
	title,
	word,
	api,
	extraKey,
	extraLabel,
	extraRequired,
	nameExample,
	extraExample,
	deleteWarning,
	showToast,
}: any) {
	const { data, loading, error, reload } = useAsync<any[]>(
		() => api.list(),
		[],
	);
	const list = data ?? [];
	const head = ['Name', extraLabel, 'Actions'];

	const [open, setOpen] = useState(false);
	const [editing, setEditing] = useState<any>(null); // null = adding a new one
	const [form, setForm] = useState(blank);
	const [errs, setErrs] = useState<{
		name?: string;
		extra?: string;
		api?: string;
	}>({});
	const [saving, setSaving] = useState(false);
	const [toDelete, setToDelete] = useState<any>(null);
	const [deleting, setDeleting] = useState(false);

	const openForm = (item: any) => {
		setEditing(item);
		setForm(item ? { name: item.name, extra: item[extraKey] ?? '' } : blank);
		setErrs({});
		setOpen(true);
	};

	const save = async (e: React.FormEvent) => {
		e.preventDefault();
		const name = form.name.trim();
		const extra = form.extra.trim();

		const found: typeof errs = {};
		if (!name) found.name = 'Name is required.';
		if (extraRequired && !extra) found.extra = `${extraLabel} is required.`;
		setErrs(found);
		if (Object.keys(found).length > 0) return;

		setSaving(true);
		try {
			const body = { name, [extraKey]: extra };
			if (editing) await api.update(editing.id, body);
			else await api.create(body);
			setOpen(false);
			reload();
			showToast(editing ? 'Changes saved' : `${name} added`);
		} catch (err: any) {
			setErrs({ api: err.message });
		} finally {
			setSaving(false);
		}
	};

	const remove = async () => {
		setDeleting(true);
		try {
			await api.remove(toDelete.id);
			reload();
			showToast(`${toDelete.name} deleted`);
		} catch (err: any) {
			showToast(err.message, 'red');
		} finally {
			setDeleting(false);
			setToDelete(null);
		}
	};

	return (
		<Card>
			<div
				className="flex items-center justify-between px-4 py-3 border-b"
				style={{ borderColor: 'var(--border)' }}
			>
				<h2 className="font-semibold">{title}</h2>
				<Button
					size="sm"
					onClick={() => openForm(null)}
				>
					<Icon.plus /> Add {word}
				</Button>
			</div>

			{error && (
				<div className="p-4">
					<Banner>
						{error}{' '}
						<button
							onClick={reload}
							className="underline"
						>
							Try again
						</button>
					</Banner>
				</div>
			)}

			{loading && !data ? (
				<Table head={head}>
					<SkeletonRows
						cols={3}
						rows={3}
					/>
				</Table>
			) : error && !data ? null : list.length === 0 ? (
				<EmptyState
					title={`No ${title.toLowerCase()} yet`}
					desc={`For example: ${nameExample}.`}
				/>
			) : (
				<Table head={head}>
					{list.map((item) => (
						<tr
							key={item.id}
							className="row"
						>
							<td className="td font-medium">{item.name}</td>
							<td
								className="td"
								style={{ color: 'var(--text-muted)' }}
							>
								{item[extraKey] || '—'}
							</td>
							<td className="td text-right">
								<div className="inline-flex gap-1">
									<button
										onClick={() => openForm(item)}
										className="btn btn-ghost btn-sm"
									>
										Edit
									</button>
									<button
										onClick={() => setToDelete(item)}
										className="btn btn-ghost btn-sm"
										style={{ color: 'var(--red)' }}
									>
										Delete
									</button>
								</div>
							</td>
						</tr>
					))}
				</Table>
			)}

			<SlideOver
				open={open}
				onClose={() => !saving && setOpen(false)}
				title={editing ? `Edit ${word}` : `Add ${word}`}
				footer={
					<>
						<Button
							variant="danger"
							onClick={() => setOpen(false)}
							disabled={saving}
						>
							Cancel
						</Button>
						<Button
							type="submit"
							form={`${word}-form`}
							disabled={saving}
						>
							{saving ? 'Saving…' : 'Save'}
						</Button>
					</>
				}
			>
				<form
					id={`${word}-form`}
					onSubmit={save}
					noValidate
					className="space-y-4"
				>
					{errs.api && <Banner>{errs.api}</Banner>}
					<Field
						label="Name *"
						error={errs.name}
					>
						<Input
							autoFocus
							value={form.name}
							onChange={(e: any) => setForm({ ...form, name: e.target.value })}
							placeholder={nameExample}
						/>
					</Field>
					<Field
						label={extraRequired ? `${extraLabel} *` : extraLabel}
						error={errs.extra}
					>
						<Input
							value={form.extra}
							onChange={(e: any) => setForm({ ...form, extra: e.target.value })}
							placeholder={extraExample}
						/>
					</Field>
				</form>
			</SlideOver>

			<ConfirmDialog
				open={!!toDelete}
				title={`Delete ${toDelete?.name}?`}
				desc={deleteWarning}
				confirmLabel="Delete"
				busy={deleting}
				onConfirm={remove}
				onClose={() => setToDelete(null)}
			/>
		</Card>
	);
}
