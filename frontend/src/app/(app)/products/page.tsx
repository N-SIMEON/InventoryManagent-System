'use client';
import { useMemo, useState } from 'react';
import {
	products,
	categories,
	units,
	type Product,
	type Category,
	type Unit,
	type ProductInput,
} from '@/lib/procurement';
import {
	Button,
	Card,
	Table,
	Badge,
	EmptyState,
	StatCard,
	SlideOver,
	Select,
	Field,
	Input,
	Textarea,
	PageHeader,
	Breadcrumbs,
	SkeletonRows,
	Banner,
	Icon,
	useAsync,
	Toast,
	ConfirmDialog,
} from '@/components/ui';
import { COMMON_PRODUCTS, COMMON_NAMES } from '@/lib/commonProducts';
import { useUrlSearch } from '@/lib/useUrlSearch';

const blank: ProductInput = {
	name: '',
	sku: '',
	barcode: '',
	costPrice: '',
	sellingPrice: '',
	trackingType: 'NONE',
	categoryId: '',
	unitId: '',
	description: '',
};

const HEAD = [
	'Product',
	'Category',
	'In stock',
	'Cost price',
	'Selling price',
	'Status',
	'Actions',
];

export default function ProductsPage() {
	// Load the three lists from the API when the page opens
	const { data, loading, error, reload } = useAsync<Product[]>(
		() => products.list(),
		[],
	);
	const { data: categoryData, loading: categoryLoading } = useAsync<Category[]>(
		() => categories.list(),
		[],
	);
	const { data: unitData, loading: unitLoading } = useAsync<Unit[]>(
		() => units.list(),
		[],
	);
	const list = data ?? [];
	const firstLoad = loading && !data; // later reloads keep the table on screen

	const [q, setQ] = useUrlSearch();
	const [filter, setFilter] = useState<'active' | 'archived' | 'all'>('active');
	const [open, setOpen] = useState(false);
	const [editing, setEditing] = useState<Product | null>(null); // null = adding a new product
	const [form, setForm] = useState<ProductInput>(blank);
	const [startForm, setStartForm] = useState<ProductInput>(blank); // the form as it was when opened
	const [saving, setSaving] = useState(false);
	const [otherName, setOtherName] = useState(false); // true = the user types the name
	const [formErr, setFormErr] = useState(''); // error from the API
	const [fieldErrs, setFieldErrs] = useState<{
		name?: string;
		sku?: string;
		costPrice?: string;
		sellingPrice?: string
	}>({}); // errors under a field
	const [askDiscard, setAskDiscard] = useState(false);
	const [toArchive, setToArchive] = useState<Product | null>(null); // product waiting for "are you sure?"
	const [toast, setToast] = useState({ message: '', tone: 'green' });
	const [busyId, setBusyId] = useState<string | null>(null);

	// The products shown in the table, after search and filter
	const rows = useMemo(
		() =>
			list.filter((p) => {
				const okQ =
					!q ||
					`${p.name} ${p.sku} ${p.barcode ?? ''}`
						.toLowerCase()
						.includes(q.toLowerCase());
				const okF =
					filter === 'all' || (filter === 'active' ? p.isActive : !p.isActive);
				return okQ && okF;
			}),
		[list, q, filter],
	);

	const counts = useMemo(
		() => ({
			total: list.length,
			active: list.filter((p) => p.isActive).length,
			archived: list.filter((p) => !p.isActive).length,
			noStock: list.filter((p) => p.isActive && p.quantity === 0).length,
		}),
		[list],
	);

	const openForm = (product: Product | null, values: ProductInput) => {
		setEditing(product);
		setForm(values);
		setStartForm(values);
		setOtherName(values.name !== '' && !COMMON_NAMES.includes(values.name));
		setFormErr('');
		setFieldErrs({});
		setOpen(true);
	};

	const openCreate = () => openForm(null, blank);

	const openEdit = (p: Product) => {
		openForm(p, {
			name: p.name,
			sku: p.sku,
			barcode: p.barcode ?? '',
			costPrice: p.costPrice,sellingPrice: p.sellingPrice,
			trackingType: p.trackingType,
			categoryId: p.categoryId ?? '',
			unitId: p.unitId ?? '',
			description: p.description ?? '',
		});
	};

	// Did the user type something that is not saved yet?
	const hasChanges = JSON.stringify(form) !== JSON.stringify(startForm);
	const closeForm = () => {
		if (saving) return;
		if (hasChanges) setAskDiscard(true);
		else setOpen(false);
	};

	const save = async (e: React.FormEvent) => {
		e.preventDefault();
		setFormErr('');
		const errs: typeof fieldErrs = {};
		if (!form.name.trim()) errs.name = 'Product name is required.';
		if (!form.sku.trim()) errs.sku = 'SKU is required.';
		if (!(Number(form.costPrice) >= 0))
			errs.costPrice = 'Cost price must be 0 or more.';
		if (!(Number(form.sellingPrice) >= 0)) errs.sellingPrice = "Selling price must be 0 or more.";
		setFieldErrs(errs);
		if (Object.keys(errs).length > 0) return;

		setSaving(true);
		try {
			if (editing) await products.update(editing.id, form);
			else await products.create(form);
			setOpen(false);
			reload();
			setToast({
				message: editing ? 'Changes saved' : 'Product created',
				tone: 'green',
			});
		} catch (err: any) {
			setFormErr(err.message);
		} finally {
			setSaving(false);
		}
	};

	// Archived products stay in the database, so old orders still work.
	const changeStatus = async (p: Product) => {
		setBusyId(p.id);
		try {
			if (p.isActive) await products.archive(p.id);
			else await products.restore(p.id);
			reload();
			setToast({
				message: p.isActive ? `${p.name} archived` : `${p.name} restored`,
				tone: 'green',
			});
		} catch (err: any) {
			setToast({ message: err.message, tone: 'red' });
		} finally {
			setBusyId(null);
			setToArchive(null);
		}
	};

	return (
		<div className="max-w-5xl mx-auto">
			<Breadcrumbs items={['Catalog & Stock', 'Products']} />
			<PageHeader
				title="Products"
				desc="Everything you buy, store and sell."
				action={
					<Button onClick={openCreate}>
						<Icon.plus /> Add product
					</Button>
				}
			/>

			<div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
				<StatCard
					label="Total"
					value={firstLoad ? '…' : counts.total}
					icon={<Icon.box />}
					tone="blue"
				/>
				<StatCard
					label="Active"
					value={firstLoad ? '…' : counts.active}
					icon={<Icon.box />}
					tone="green"
				/>
				<StatCard
					label="Archived"
					value={firstLoad ? '…' : counts.archived}
					icon={<Icon.box />}
					tone="slate"
				/>
				<StatCard
					label="Out of stock"
					value={firstLoad ? '…' : counts.noStock}
					icon={<Icon.box />}
					tone="amber"
				/>
			</div>

			<Card>
				{/* Search and filter */}
				<div
					className="flex flex-col sm:flex-row gap-2 p-3 border-b"
					style={{ borderColor: 'var(--border)' }}
				>
					<div className="relative flex-1">
						<span
							className="absolute left-3 top-1/2 -translate-y-1/2"
							style={{ color: 'var(--text-faint)' }}
						>
							<Icon.search />
						</span>
						<Input
							placeholder="Search by name, SKU or barcode"
							value={q}
							onChange={(e: any) => setQ(e.target.value)}
							className="pl-9"
						/>
					</div>
					<div className="flex gap-1">
						{(['active', 'archived', 'all'] as const).map((f) => (
							<button
								key={f}
								onClick={() => setFilter(f)}
								className="btn btn-sm"
								style={
									filter === f
										? { background: 'var(--surface-2)', color: 'var(--text)' }
										: { background: 'transparent', color: 'var(--text-muted)' }
								}
							>
								{f[0].toUpperCase() + f.slice(1)}
							</button>
						))}
					</div>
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

				{firstLoad ? (
					<Table head={HEAD}>
						<SkeletonRows cols={7} />
					</Table>
				) : error && !data ? null : rows.length === 0 ? (
					<EmptyState
						title={list.length === 0 ? 'No products yet' : 'No products match'}
						desc={
							list.length === 0
								? 'Add your first product, then you can order it from a supplier.'
								: 'Try clearing the search or switching the filter.'
						}
						action={
							list.length === 0 ? (
								<Button onClick={openCreate}>
									<Icon.plus /> Add product
								</Button>
							) : undefined
						}
					/>
				) : (
					<Table head={HEAD}>
						{rows.map((p) => (
							<tr
								key={p.id}
								className="row"
							>
								<td className="td">
									<div className="font-medium">{p.name}</div>
									<div
										className="text-xs"
										style={{ color: 'var(--text-faint)' }}
									>
										{[p.sku, p.barcode].filter(Boolean).join(' · ')}
									</div>
								</td>
								<td
									className="td"
									style={{ color: 'var(--text-muted)' }}
								>
									{p.category?.name ?? '—'}
								</td>
								<td className="td">
									{p.quantity} {p.unit?.abbreviation ?? ''}
								</td>
								<td className="td">{Number(p.costPrice).toFixed(2)}</td>
								<td className="td">{Number(p.sellingPrice).toFixed(2)}</td>
								<td className="td">
									<Badge tone={p.isActive ? 'green' : 'slate'}>
										{p.isActive ? 'Active' : 'Archived'}
									</Badge>
								</td>
								<td className="td text-right">
									<div className="inline-flex gap-1">
										<button
											onClick={() => openEdit(p)}
											className="btn btn-ghost btn-sm"
										>
											Edit
										</button>
										<button
											onClick={() =>
												p.isActive ? setToArchive(p) : changeStatus(p)
											}
											disabled={busyId === p.id}
											className="btn btn-ghost btn-sm"
											style={{
												color: p.isActive ? 'var(--red)' : 'var(--green)',
											}}
										>
											{busyId === p.id
												? '…'
												: p.isActive
													? 'Archive'
													: 'Restore'}
										</button>
									</div>
								</td>
							</tr>
						))}
					</Table>
				)}

				{rows.length > 0 && (
					<div
						className="px-4 py-3 text-xs border-t"
						style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
					>
						Showing {rows.length} of {list.length}
					</div>
				)}
			</Card>

			{/* One form for both adding and editing */}
			<SlideOver
				open={open}
				onClose={closeForm}
				title={editing ? 'Edit product' : 'Add product'}
				footer={
					<>
						<Button
							variant="danger"
							onClick={closeForm}
							disabled={saving}
						>
							Cancel
						</Button>
						<Button
							type="submit"
							form="product-form"
							disabled={saving}
						>
							{saving ? 'Saving…' : editing ? 'Save changes' : 'Create product'}
						</Button>
					</>
				}
			>
				{/* A real <form>, so pressing Enter also saves */}
				<form
					id="product-form"
					onSubmit={save}
					noValidate
					className="space-y-4"
				>
					{formErr && <Banner>{formErr}</Banner>}
					<Field
						label="Product name *"
						error={fieldErrs.name}
					>
						<Select
							value={otherName ? 'OTHER' : form.name}
							onChange={(e: any) => {
								const isOther = e.target.value === 'OTHER';
								setOtherName(isOther);
								setForm({ ...form, name: isOther ? '' : e.target.value });
							}}
						>
							<option value="">Choose a product</option>
							<option value="OTHER">Other (type the name)</option>
							{COMMON_PRODUCTS.map((g) => (
								<optgroup
									key={g.group}
									label={g.group}
								>
									{g.names.map((n) => (
										<option
											key={n}
											value={n}
										>
											{n}
										</option>
									))}
								</optgroup>
							))}
						</Select>
						{otherName && (
							<div className="mt-2">
								<Input
									autoFocus
									value={form.name}
									onChange={(e: any) =>
										setForm({ ...form, name: e.target.value })
									}
									placeholder="Type the product name"
								/>
							</div>
						)}
					</Field>
					<Field
						label="SKU *"
						error={fieldErrs.sku}
						hint="Your own product code. It is saved in capital letters."
					>
						<Input
							value={form.sku}
							onChange={(e: any) => setForm({ ...form, sku: e.target.value })}
							placeholder="COLA-500"
						/>
					</Field>
					<Field label="Barcode">
						<Input
							value={form.barcode}
							onChange={(e: any) =>
								setForm({ ...form, barcode: e.target.value })
							}
							placeholder="Scan or type the barcode"
						/>
					</Field>
					<Field
						label="Category"
						hint={
							categoryData?.length === 0
								? 'You have no categories yet. You can save without one.'
								: undefined
						}
					>
						<Select
							value={form.categoryId}
							disabled={categoryLoading}
							onChange={(e: any) =>
								setForm({ ...form, categoryId: e.target.value })
							}
						>
							<option value="">
								{categoryLoading ? 'Loading…' : 'No category'}
							</option>
							{(categoryData ?? []).map((c) => (
								<option
									key={c.id}
									value={c.id}
								>
									{c.name}
								</option>
							))}
						</Select>
					</Field>
					<Field
						label="Unit"
						hint={
							unitData?.length === 0
								? 'You have no units yet. You can save without one.'
								: undefined
						}
					>
						<Select
							value={form.unitId}
							disabled={unitLoading}
							onChange={(e: any) =>
								setForm({ ...form, unitId: e.target.value })
							}
						>
							<option value="">{unitLoading ? 'Loading…' : 'No unit'}</option>
							{(unitData ?? []).map((u) => (
								<option
									key={u.id}
									value={u.id}
								>
									{u.name} ({u.abbreviation})
								</option>
							))}
						</Select>
					</Field>
					<Field
						label="Cost price"
						error={fieldErrs.costPrice}
					>
						<Input
							type="number"
							min="0"
							step="any"
							value={form.costPrice}
							onChange={(e: any) =>
								setForm({ ...form, costPrice: e.target.value })
							}
							placeholder="0.00"
						/>
					</Field>
					        <Field label="Selling price" error={fieldErrs.sellingPrice} hint="What your customer pays. It is filled in on sales orders.">
          <Input type="number" min="0" step="any" value={form.sellingPrice} onChange={(e: any) => setForm({ ...form, sellingPrice: e.target.value })} placeholder="0.00" />
        </Field>
					<Field
						label="Tracking"
						hint={
							editing && editing.quantity !== 0
								? 'You cannot change this while the product has stock.'
								: 'Lot: batches with expiry dates. Serial: every item has its own number.'
						}
					>
						<Select
							value={form.trackingType}
							disabled={!!editing && editing.quantity !== 0}
							onChange={(e: any) =>
								setForm({ ...form, trackingType: e.target.value })
							}
						>
							<option value="NONE">None</option>
							<option value="LOT">Lot</option>
							<option value="SERIAL">Serial number</option>
						</Select>
					</Field>
					<Field label="Description">
						<Textarea
							rows={3}
							value={form.description}
							onChange={(e: any) =>
								setForm({ ...form, description: e.target.value })
							}
						/>
					</Field>
				</form>
			</SlideOver>

			<ConfirmDialog
				open={!!toArchive}
				title={`Archive ${toArchive?.name}?`}
				desc="It will be hidden from the active list. Old orders keep working, and you can restore it at any time."
				confirmLabel="Archive"
				busy={!!busyId}
				onConfirm={() => toArchive && changeStatus(toArchive)}
				onClose={() => setToArchive(null)}
			/>
			<ConfirmDialog
				open={askDiscard}
				title="Discard your changes?"
				desc="What you typed has not been saved."
				confirmLabel="Discard"
				cancelLabel="Keep editing"
				onConfirm={() => {
					setAskDiscard(false);
					setOpen(false);
				}}
				onClose={() => setAskDiscard(false)}
			/>
			<Toast
				message={toast.message}
				tone={toast.tone}
				onClose={() => setToast({ ...toast, message: '' })}
			/>
		</div>
	);
}
