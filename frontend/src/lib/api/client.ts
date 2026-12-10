import type {
  AssignableProfile,
  Attribute,
  AttributeDetail,
  AttributeInput,
  AttributeSummary,
  Category,
  CategoryDetail,
  CategoryInput,
  CreateProductInput,
  CreateUserInput,
  DashboardSummary,
  ListAttributesParams,
  ListCategoriesParams,
  ListPermissionProfilesParams,
  ListProductsParams,
  ListSectorsParams,
  ListUsersParams,
  LoginInput,
  ManagedUser,
  ManagedUserDetail,
  NewRevisionInput,
  Page,
  PermissionProfile,
  PermissionProfileDetail,
  PermissionProfileInput,
  Product,
  ProductDetail,
  Revision,
  RevisionInput,
  RevisionSummary,
  Sector,
  SectorDetail,
  SectorInput,
  SectorTemplate,
  SelectorResult,
  SelectorSearchInput,
  SetupStatus,
  StatusPageParams,
  ListTagsParams,
  TagDimension,
  TagInput,
  TagDetail,
  TagRow,
  TagRowInput,
  UpdateProductInput,
  UpdateUserInput,
  User,
  UserPage,
} from "./types";

export const UNAVAILABLE_MESSAGE =
  "No se pudo conectar con el servidor. Inténtelo nuevamente.";

export class ApiError extends Error {
  constructor(
    /** HTTP status, or 0 when the request never got a response. */
    readonly status: number,
    message: string,
    /** Request field that caused the error, when the API reports it. */
    readonly field?: string,
    /** Field-level validation messages. */
    readonly details: string[] = [],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      cache: "no-store",
      credentials: "same-origin",
      ...init,
    });
  } catch {
    throw new ApiError(0, UNAVAILABLE_MESSAGE);
  }

  // The rewrite answers with plain text when the API process is down.
  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const { message, field, details } = errorBody(body);
    throw new ApiError(
      response.status,
      typeof message === "string" ? message : UNAVAILABLE_MESSAGE,
      typeof field === "string" ? field : undefined,
      Array.isArray(details) ? details.map(String) : [],
    );
  }
  return body as T;
}

function errorBody(body: unknown): Record<string, unknown> {
  return typeof body === "object" && body !== null
    ? (body as Record<string, unknown>)
    : {};
}

/** Query string shared by the paginated catalog lists. */
function pageQuery({
  page,
  pageSize,
  search,
  isActive,
}: StatusPageParams): URLSearchParams {
  const query = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });
  if (search) query.set("search", search);
  if (isActive !== undefined) query.set("isActive", String(isActive));
  return query;
}

function json(method: "POST" | "PATCH" | "PUT", input: object): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  };
}

export const api = {
  setupStatus: () => request<SetupStatus>("/setup/status"),
  initialize: () => request<SetupStatus>("/setup/init", { method: "POST" }),
  login: (input: LoginInput) =>
    request<User>("/auth/login", json("POST", input)),
  logout: () => request<void>("/auth/logout", { method: "POST" }),
  /** Home page figures; needs READ in Productos. */
  dashboard: {
    summary: (signal?: AbortSignal) =>
      request<DashboardSummary>("/dashboard", { signal }),
  },
  users: {
    list: (
      { page, pageSize, search, role }: ListUsersParams,
      signal?: AbortSignal,
    ) => {
      const query = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      if (search) query.set("search", search);
      if (role) query.set("role", role);
      return request<UserPage>(`/users?${query}`, { signal });
    },
    get: (id: number, signal?: AbortSignal) =>
      request<ManagedUserDetail>(`/users/${id}`, { signal }),
    create: (input: CreateUserInput) =>
      request<ManagedUser>("/users", json("POST", input)),
    update: (id: number, input: UpdateUserInput) =>
      request<ManagedUser>(`/users/${id}`, json("PATCH", input)),
    /**
     * Active profiles the signed-in user may assign, by name: every one for
     * MASTER and ADMIN, those within its own levels for an EMPLOYEE. Needs
     * FULL in Usuarios.
     */
    assignableProfiles: (signal?: AbortSignal) =>
      request<AssignableProfile[]>("/users/assignable-profiles", { signal }),
  },
  /** Section access of EMPLOYEE users; only MASTER and ADMIN manage them. */
  permissionProfiles: {
    list: (params: ListPermissionProfilesParams, signal?: AbortSignal) =>
      request<Page<PermissionProfile>>(
        `/permission-profiles?${pageQuery(params)}`,
        { signal },
      ),
    /** One profile, with the names of its creator and last editor. */
    get: (id: number, signal?: AbortSignal) =>
      request<PermissionProfileDetail>(`/permission-profiles/${id}`, {
        signal,
      }),
    create: (input: Omit<PermissionProfileInput, "isActive">) =>
      request<PermissionProfile>("/permission-profiles", json("POST", input)),
    /** Omitted fields are left unchanged; permissions replace the matrix. */
    update: (id: number, input: Partial<PermissionProfileInput>) =>
      request<PermissionProfileDetail>(
        `/permission-profiles/${id}`,
        json("PATCH", input),
      ),
  },
  sectors: {
    list: (params: ListSectorsParams, signal?: AbortSignal) =>
      request<Page<Sector>>(`/sectors?${pageQuery(params)}`, { signal }),
    /** One sector, with the names of its creator and last editor. */
    get: (id: number, signal?: AbortSignal) =>
      request<SectorDetail>(`/sectors/${id}`, { signal }),
    create: (input: SectorInput) =>
      request<Sector>("/sectors", json("POST", input)),
    update: (id: number, input: Partial<SectorInput>) =>
      request<Sector>(`/sectors/${id}`, json("PATCH", input)),
  },
  categories: {
    list: (params: ListCategoriesParams, signal?: AbortSignal) => {
      const query = pageQuery(params);
      if (params.sectorId !== undefined) {
        query.set("sectorId", String(params.sectorId));
      }
      return request<Page<Category>>(`/categories?${query}`, { signal });
    },
    /** One category, with the names of its creator and last editor. */
    get: (id: number, signal?: AbortSignal) =>
      request<CategoryDetail>(`/categories/${id}`, { signal }),
    create: (input: CategoryInput) =>
      request<Category>("/categories", json("POST", input)),
    update: (id: number, input: Partial<CategoryInput>) =>
      request<Category>(`/categories/${id}`, json("PATCH", input)),
  },
  attributes: {
    list: (params: ListAttributesParams, signal?: AbortSignal) => {
      const query = pageQuery(params);
      if (params.block) query.set("block", params.block);
      if (params.valueType) query.set("valueType", params.valueType);
      return request<Page<Attribute>>(`/attributes?${query}`, { signal });
    },
    /** One attribute, with the names of its creator and last editor. */
    get: (id: number, signal?: AbortSignal) =>
      request<AttributeDetail>(`/attributes/${id}`, { signal }),
    create: (input: AttributeInput) =>
      request<Attribute>("/attributes", json("POST", input)),
    update: (id: number, input: Partial<AttributeInput>) =>
      request<Attribute>(`/attributes/${id}`, json("PATCH", input)),
  },
  products: {
    list: (params: ListProductsParams, signal?: AbortSignal) => {
      const query = pageQuery(params);
      if (params.sectorId !== undefined) {
        query.set("sectorId", String(params.sectorId));
      }
      if (params.categoryId !== undefined) {
        query.set("categoryId", String(params.categoryId));
      }
      if (params.tagIds?.length) query.set("tagIds", params.tagIds.join(","));
      return request<Page<Product>>(`/products?${query}`, { signal });
    },
    /** The product with its current revision. */
    get: (id: number, signal?: AbortSignal) =>
      request<ProductDetail>(`/products/${id}`, { signal }),
    create: (input: CreateProductInput) =>
      request<ProductDetail>("/products", json("POST", input)),
    update: (id: number, input: UpdateProductInput) =>
      request<ProductDetail>(`/products/${id}`, json("PATCH", input)),
    revisions: (id: number, signal?: AbortSignal) =>
      request<RevisionSummary[]>(`/products/${id}/revisions`, { signal }),
    revision: (id: number, number: number, signal?: AbortSignal) =>
      request<Revision>(`/products/${id}/revisions/${number}`, { signal }),
    /** Creates a revision with its values; the current one becomes history. */
    newRevision: (id: number, input: NewRevisionInput) =>
      request<Revision>(`/products/${id}/revisions`, json("POST", input)),
    /** Replaces the classification tags of the product. */
    setTags: (id: number, tagIds: number[]) =>
      request<ProductDetail>(`/products/${id}/tags`, json("PUT", { tagIds })),
    /** Only the current revision can be saved. */
    saveRevision: (id: number, number: number, input: RevisionInput) =>
      request<Revision>(
        `/products/${id}/revisions/${number}`,
        json("PUT", input),
      ),
  },
  /** Classification dimensions with their tags, in display order. */
  tags: {
    list: (includeInactive: boolean, signal?: AbortSignal) =>
      request<TagDimension[]>(
        `/tag-dimensions?includeInactive=${includeInactive}`,
        { signal },
      ),
    createDimension: (input: TagInput) =>
      request<TagDimension>("/tag-dimensions", json("POST", input)),
    updateDimension: (id: number, input: Partial<TagInput>) =>
      request<TagDimension>(`/tag-dimensions/${id}`, json("PATCH", input)),
    /** Takes every dimension in its new order. */
    reorderDimensions: (dimensionIds: number[]) =>
      request<TagDimension[]>(
        "/tag-dimensions/order",
        json("PUT", { dimensionIds }),
      ),
    /** Every tag with its dimension, in selector order. */
    listRows: (params: ListTagsParams, signal?: AbortSignal) => {
      const query = pageQuery(params);
      if (params.dimensionId !== undefined) {
        query.set("dimensionId", String(params.dimensionId));
      }
      if (params.sortBy !== undefined) {
        query.set("sortBy", params.sortBy);
      }
      if (params.sortDir !== undefined) {
        query.set("sortDir", params.sortDir);
      }
      return request<Page<TagRow>>(`/tags?${query}`, { signal });
    },
    /** One tag, with the names of its creator and last editor. */
    get: (id: number, signal?: AbortSignal) =>
      request<TagDetail>(`/tags/${id}`, { signal }),
    /** With dimensionName, also creates the dimension. */
    create: (input: TagRowInput) =>
      request<TagRow>("/tags", json("POST", input)),
    /** dimensionId or dimensionName moves the tag. */
    update: (id: number, input: Partial<TagRowInput>) =>
      request<TagRow>(`/tags/${id}`, json("PATCH", input)),
    /** Takes every tag of the dimension in its new order. */
    reorder: (dimensionId: number, tagIds: number[]) =>
      request<TagDimension>(
        `/tag-dimensions/${dimensionId}/tags/order`,
        json("PUT", { tagIds }),
      ),
  },
  /**
   * Faceted product selector for the technical advisor: one page of the
   * matching products, with facets counted over all of them.
   */
  selector: {
    search: (input: SelectorSearchInput, signal?: AbortSignal) =>
      request<SelectorResult>("/selector/search", {
        ...json("POST", input),
        signal,
      }),
  },
  /** Technical sheet template of a sector; changes answer the whole template. */
  templates: {
    get: (sectorId: number, signal?: AbortSignal) =>
      request<SectorTemplate>(`/sectors/${sectorId}/attributes`, { signal }),
    available: (sectorId: number, signal?: AbortSignal) =>
      request<AttributeSummary[]>(`/sectors/${sectorId}/attributes/available`, {
        signal,
      }),
    add: (sectorId: number, attributeId: number, required: boolean) =>
      request<SectorTemplate>(
        `/sectors/${sectorId}/attributes`,
        json("POST", { attributeId, required }),
      ),
    setRequired: (sectorId: number, attributeId: number, required: boolean) =>
      request<SectorTemplate>(
        `/sectors/${sectorId}/attributes/${attributeId}`,
        json("PATCH", { required }),
      ),
    reorder: (sectorId: number, attributeIds: number[]) =>
      request<SectorTemplate>(
        `/sectors/${sectorId}/attributes/order`,
        json("PUT", { attributeIds }),
      ),
    remove: (sectorId: number, attributeId: number) =>
      request<SectorTemplate>(
        `/sectors/${sectorId}/attributes/${attributeId}`,
        {
          method: "DELETE",
        },
      ),
  },
};
