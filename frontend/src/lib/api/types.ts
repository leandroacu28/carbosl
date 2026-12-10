export type Role = "MASTER" | "ADMIN" | "EMPLOYEE";

export interface User {
  id: number;
  username: string;
  role: Role;
}

export interface UserReference {
  id: number;
  username: string;
}

/** A user as returned by the user management endpoints. */
export interface ManagedUser {
  id: number;
  firstName: string | null;
  lastName: string | null;
  dni: string | null;
  username: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  creator: UserReference | null;
  updater: UserReference | null;
  /** Only EMPLOYEE users have one; null for MASTER and ADMIN. */
  permissionProfile: UserPermissionProfile | null;
}

/** A profile that the signed-in user may give to an employee. */
export interface AssignableProfile {
  id: number;
  name: string;
}

/** The profile of a user; an inactive one grants nothing. */
export interface UserPermissionProfile extends AssignableProfile {
  isActive: boolean;
}

/** One user with the names of who created it and who last edited it. */
export interface ManagedUserDetail extends ManagedUser {
  creator: AuditUser | null;
  /** Null until the first edit. */
  updater: AuditUser | null;
}

export interface UserPage {
  items: ManagedUser[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ListUsersParams {
  page: number;
  pageSize: number;
  search: string;
  /** Every role when omitted. */
  role?: Role;
}

export interface CreateUserInput {
  firstName: string;
  lastName: string;
  dni: string;
  username: string;
  password: string;
  role: Role;
  /**
   * Required for EMPLOYEE, an active profile; MASTER and ADMIN have none, so
   * it is omitted for them. Promoting an employee clears it.
   */
  permissionProfileId?: number;
  isActive: boolean;
}

/** Omitted fields are left unchanged. */
export type UpdateUserInput = Partial<CreateUserInput>;

export interface SetupStatus {
  initialized: boolean;
  masterUsername: string | null;
}

export interface LoginInput {
  username: string;
  password: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface PageParams {
  page: number;
  pageSize: number;
  search: string;
}

export interface Sector {
  id: number;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  creator: UserReference | null;
  updater: UserReference | null;
}

export interface Category extends Sector {
  sector: Pick<Sector, "id" | "name">;
}

/** One sector with who created it and who last edited it. */
export interface SectorDetail extends Sector {
  creator: AuditUser | null;
  /** Null until the first edit. */
  updater: AuditUser | null;
}

/** One category with who created it and who last edited it. */
export interface CategoryDetail extends Category {
  creator: AuditUser | null;
  /** Null until the first edit. */
  updater: AuditUser | null;
}

/** Page of a catalog list that can be filtered by status. */
export interface StatusPageParams extends PageParams {
  /** Active and inactive when omitted. */
  isActive?: boolean;
}

export type ListSectorsParams = StatusPageParams;

export interface ListCategoriesParams extends StatusPageParams {
  /** Every sector when omitted. */
  sectorId?: number;
}

export interface SectorInput {
  name: string;
  isActive: boolean;
}

export interface CategoryInput extends SectorInput {
  sectorId: number;
}

export type AttributeBlock =
  "HEADER" | "CHEMICAL_COMPOSITION" | "PHYSICAL_PROPERTIES" | "OTHER";

export type AttributeValueType = "TEXT" | "OPTION" | "NUMBER" | "SERIES";

export interface AttributeOption {
  id: number;
  value: string;
  position: number;
  isActive: boolean;
}

export interface Attribute extends Sector {
  /** Null when the attribute has no unit. */
  unit: string | null;
  block: AttributeBlock;
  valueType: AttributeValueType;
  filterable: boolean;
  /** In display order; only OPTION attributes have options. */
  options: AttributeOption[];
}

/** One attribute with who created it and who last edited it. */
export interface AttributeDetail extends Attribute {
  creator: AuditUser | null;
  /** Null until the first edit. */
  updater: AuditUser | null;
}

export interface ListAttributesParams extends StatusPageParams {
  /** Every block when omitted. */
  block?: AttributeBlock;
  /** Every type when omitted. */
  valueType?: AttributeValueType;
}

export interface AttributeOptionInput {
  /** Absent for a new option. */
  id?: number;
  value: string;
  isActive: boolean;
}

export interface AttributeInput {
  name: string;
  /** Empty when the attribute has no unit. */
  unit: string;
  block: AttributeBlock;
  valueType: AttributeValueType;
  filterable: boolean;
  isActive: boolean;
  /** The whole list, in order. Existing options cannot be left out. */
  options: AttributeOptionInput[];
}

export type AttributeSummary = Pick<
  Attribute,
  "id" | "name" | "unit" | "block" | "valueType" | "filterable" | "isActive"
>;

export interface TemplateRow {
  position: number;
  required: boolean;
  attribute: AttributeSummary;
}

export interface SectorTemplate {
  sector: Pick<Sector, "id" | "name" | "isActive">;
  /** In template order. */
  items: TemplateRow[];
}

export type NumericQualifier = "EQ" | "LT" | "GT" | "RANGE" | "NOT_APPLICABLE";

/** Parsed bounds of a numeric value; decimals come as strings. */
export interface NumericBounds {
  qualifier: NumericQualifier | null;
  minValue: string | null;
  maxValue: string | null;
}

export interface SeriesPoint extends NumericBounds {
  position: number;
  /** Test temperature in °C; null when the value has no temperature. */
  temperature: number | null;
  text: string;
}

export interface SheetValue extends NumericBounds {
  /** As printed on the sheet, for TEXT and NUMBER. */
  text: string | null;
  /** Test condition of NUMBER and SERIES values. */
  condition: string | null;
  option: { id: number; value: string } | null;
  attribute: Pick<Attribute, "id" | "name" | "unit" | "block" | "valueType">;
  points: SeriesPoint[];
  /** Order in the sector template; null if no longer part of it. */
  position: number | null;
}

export interface RevisionSummary {
  id: number;
  number: number;
  /** YYYY-MM-DD. */
  date: string;
  /** The highest number is the current revision; only it can be edited. */
  isCurrent: boolean;
  createdAt: string;
  updatedAt: string;
  /** Why the revision was created; null for the first one when left empty. */
  detail: string | null;
  creator: AuditUser | null;
  /** Null until the first edit. */
  updater: AuditUser | null;
}

export interface Revision extends RevisionSummary {
  /** In template order; values outside the template come last. */
  values: SheetValue[];
}

export interface Product extends Sector {
  /** Code of the technical sheet, e.g. "A023". */
  code: string;
  category: Pick<Category, "id" | "name" | "sector">;
  currentRevision: { number: number; date: string } | null;
}

export interface ProductDetail extends Product {
  creator: AuditUser | null;
  /** Null until the first edit. */
  updater: AuditUser | null;
  /** The current revision. */
  revision: Revision | null;
  /** Classification tags, grouped by dimension in display order. */
  tags: ProductTagGroup[];
}

export interface TagSummary {
  id: number;
  name: string;
  isActive: boolean;
}

export interface ProductTagGroup {
  dimension: TagSummary;
  tags: TagSummary[];
}

export interface Tag extends Sector {
  position: number;
}

/** A classification dimension (Industria, Atmósfera…) with its tags. */
export interface TagDimension extends Sector {
  position: number;
  /** In display order. */
  tags: Tag[];
}

export interface TagInput {
  name: string;
  isActive: boolean;
}

/** A tag with its dimension, as the flat tag list shows it. */
export interface TagRow extends Tag {
  dimension: Pick<TagDimension, "id" | "name" | "position" | "isActive">;
  /** With names, for the list's "Creado por" column. */
  creator: AuditUser | null;
}

/** A user with the names shown in audit information. */
export interface AuditUser extends UserReference {
  firstName: string | null;
  lastName: string | null;
}

/** One tag with who created it and who last edited it. */
export interface TagDetail extends TagRow {
  creator: AuditUser | null;
  /** Null until the first edit. */
  updater: AuditUser | null;
}

/**
 * order: the product selector order (dimension, then tag position).
 * dimension: by dimension name, each dimension's tags in order.
 */
export type TagSort = "order" | "dimension";
export type SortDirection = "asc" | "desc";

export interface ListTagsParams extends StatusPageParams {
  /** Every dimension when omitted. */
  dimensionId?: number;
  /** "order", ascending, when omitted. */
  sortBy?: TagSort;
  sortDir?: SortDirection;
}

/**
 * A tag and its dimension: an existing one (dimensionId) or a new one created
 * along with the tag (dimensionName). Exactly one of them on create; on
 * update, either one moves the tag.
 */
export interface TagRowInput extends TagInput {
  dimensionId?: number;
  dimensionName?: string;
}

export interface ListProductsParams extends StatusPageParams {
  /** Every sector when omitted. */
  sectorId?: number;
  /** Every category when omitted. */
  categoryId?: number;
  /** Products must have every one of these tags. */
  tagIds?: number[];
}

export interface SheetValueInput {
  attributeId: number;
  text?: string;
  optionId?: number;
  condition?: string;
  points?: { temperature: number | null; text: string }[];
}

export interface RevisionInput {
  /** YYYY-MM-DD. */
  date: string;
  values: SheetValueInput[];
  /**
   * Why the revision was created. Omitted leaves it unchanged; null clears
   * it, which only the first revision of a product allows.
   */
  detail?: string | null;
}

/**
 * Creates a revision with its values in one step; the current one becomes
 * history. Sent only when the user saves the new revision draft.
 */
export interface NewRevisionInput {
  number: number;
  /** YYYY-MM-DD. */
  date: string;
  /** Required: why the revision is created. */
  detail: string;
  values: SheetValueInput[];
}

export interface CreateProductInput {
  name: string;
  code: string;
  categoryId: number;
  isActive: boolean;
  revision: RevisionInput & { number: number };
}

export type UpdateProductInput = Partial<Omit<CreateProductInput, "revision">>;

/** Interview data for the product selector; every field is optional. */
export interface SelectorSearchInput {
  /** Every word must match the product name or code. */
  search?: string;
  sectorIds?: number[];
  categoryIds?: number[];
  /** Any tag of a dimension, and every dimension with a selection. */
  tagIds?: number[];
  /** Products whose value can fall within [min, max]; both inclusive. */
  numeric?: { attributeId: number; min?: number; max?: number }[];
  /** Products that chose any of the options. */
  options?: { attributeId: number; optionIds: number[] }[];
  /** 1 when omitted. */
  page?: number;
  /** 20, 50 or 100; 20 when omitted. */
  pageSize?: number;
}

export interface SelectorValue {
  attributeId: number;
  /** As printed for NUMBER values; null for OPTION values. */
  text: string | null;
  option: { id: number; value: string } | null;
  qualifier: NumericQualifier | null;
  min: string | null;
  max: string | null;
}

export interface SelectorItem {
  id: number;
  name: string;
  code: string;
  sector: { id: number; name: string };
  category: { id: number; name: string };
  currentRevision: { number: number; date: string } | null;
  /** Values of the attributes being filtered, in filter order. */
  values: SelectorValue[];
  /** Active tags, by dimension and tag order. */
  tags: { id: number; name: string; dimensionId: number }[];
}

export interface TagFacet {
  dimension: { id: number; name: string };
  tags: { id: number; name: string; count: number; selected: boolean }[];
}

export interface OptionFacet {
  attribute: { id: number; name: string };
  options: { id: number; value: string; count: number; selected: boolean }[];
}

export interface NumericFacet {
  attribute: { id: number; name: string; unit: string | null };
  min: number | null;
  max: number | null;
  /** Products with a usable value. */
  count: number;
  /** Products whose value is missing or does not apply. */
  missing: number;
}

export interface SelectorFacets {
  tags: TagFacet[];
  options: OptionFacet[];
  numeric: NumericFacet[];
}

export interface SelectorResult {
  /** The requested page, sorted by name; empty past the last page. */
  items: SelectorItem[];
  /** Every matching product, not only this page. */
  total: number;
  page: number;
  pageSize: number;
  /** Counted over every matching product, not only this page. */
  facets: SelectorFacets;
  /** Per numeric filter, products dropped only for lacking a value. */
  excludedForMissingData: { attributeId: number; count: number }[];
}

/** Sections whose access a permission profile sets, as the API names them. */
export type PermissionSection =
  | "SELECTOR"
  | "PRODUCTS"
  | "SECTORS"
  | "CATEGORIES"
  | "ATTRIBUTES"
  | "TAGS"
  | "USERS";

/** NONE: no access; READ: read only; FULL: what ADMIN can do. */
export type PermissionLevel = "NONE" | "READ" | "FULL";

/** Level of every section; the API requires every key. */
export type PermissionMap = Record<PermissionSection, PermissionLevel>;

/** The signed-in user, as /auth/me returns it, with its effective levels. */
export interface SessionUser extends User {
  permissions: PermissionMap;
}

export interface PermissionProfile extends Sector {
  permissions: PermissionMap;
}

/** One profile with who created it and who last edited it. */
export interface PermissionProfileDetail extends PermissionProfile {
  creator: AuditUser | null;
  /** Null until the first edit. */
  updater: AuditUser | null;
}

export type ListPermissionProfilesParams = StatusPageParams;

export interface PermissionProfileInput {
  name: string;
  /** The whole matrix; it replaces the stored one. */
  permissions: PermissionMap;
  isActive: boolean;
}

export interface DashboardSummary {
  products: { active: number; inactive: number };
  /** Revisions created this calendar month (server time zone). */
  revisionsThisMonth: number;
  revisionsLastMonth: number;
  /** Active sectors, most active products first. */
  bySector: { sectorId: number; name: string; active: number }[];
  /** Last revisions created, newest first. */
  recentRevisions: {
    productId: number;
    productName: string;
    code: string;
    number: number;
    /** Date printed on the sheet, YYYY-MM-DD. */
    date: string;
    createdAt: string;
    author: AuditUser | null;
  }[];
}
