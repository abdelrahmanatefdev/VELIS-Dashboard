import { z } from 'zod'

export const uuidSchema = z.string().uuid('Invalid UUID format')

const hexCodeSchema = z
  .string()
  .trim()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'Hex code must be in #RRGGBB format')

export const statusUpdateSchema = z.object({
  is_active: z.boolean(),
})

export const listProductsQuerySchema = z.object({
  search: z.string().trim().max(150).optional(),
  is_active: z
    .enum(['true', 'false'])
    .transform((val) => val === 'true')
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
})

export const createSizeSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Size name is required')
    .max(50, 'Size name must be at most 50 characters'),
  is_active: z.boolean().optional(),
})

export const updateSizeSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Size name cannot be empty')
      .max(50, 'Size name must be at most 50 characters')
      .optional(),
    is_active: z.boolean().optional(),
  })
  .refine(
    (data) => data.name !== undefined || data.is_active !== undefined,
    { message: 'At least one field must be provided for update' }
  )

export const createColorSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Color name is required')
    .max(50, 'Color name must be at most 50 characters'),
  hex_code: hexCodeSchema.nullable().optional(),
  is_active: z.boolean().optional(),
})

export const updateColorSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Color name cannot be empty')
      .max(50, 'Color name must be at most 50 characters')
      .optional(),
    hex_code: hexCodeSchema.nullable().optional(),
    is_active: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.hex_code !== undefined ||
      data.is_active !== undefined,
    { message: 'At least one field must be provided for update' }
  )

export const createProductSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Product name is required')
      .max(150, 'Product name must be at most 150 characters'),
    product_code: z
      .string()
      .trim()
      .min(1, 'Product code is required')
      .max(50, 'Product code must be at most 50 characters'),
    description: z
      .string()
      .trim()
      .max(5000, 'Description must be at most 5000 characters')
      .nullable()
      .optional(),
    default_selling_price: z
      .number()
      .finite('Selling price must be a finite number')
      .min(0, 'Selling price cannot be negative'),
    image_url: z
      .string()
      .trim()
      .url('Image URL must be a valid URL')
      .nullable()
      .optional(),
    is_active: z.boolean().optional(),
    sizes: z.array(createSizeSchema).optional(),
    colors: z.array(createColorSchema).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.sizes) {
      const seen = new Set<string>()
      data.sizes.forEach((size, index) => {
        if (seen.has(size.name)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['sizes', index, 'name'],
            message: `Duplicate size name "${size.name}"`,
          })
        }
        seen.add(size.name)
      })
    }

    if (data.colors) {
      const seen = new Set<string>()
      data.colors.forEach((color, index) => {
        if (seen.has(color.name)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['colors', index, 'name'],
            message: `Duplicate color name "${color.name}"`,
          })
        }
        seen.add(color.name)
      })
    }
  })

export const updateProductSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Product name cannot be empty')
      .max(150, 'Product name must be at most 150 characters')
      .optional(),
    product_code: z
      .string()
      .trim()
      .min(1, 'Product code cannot be empty')
      .max(50, 'Product code must be at most 50 characters')
      .optional(),
    description: z
      .string()
      .trim()
      .max(5000, 'Description must be at most 5000 characters')
      .nullable()
      .optional(),
    default_selling_price: z
      .number()
      .finite('Selling price must be a finite number')
      .min(0, 'Selling price cannot be negative')
      .optional(),
    image_url: z
      .string()
      .trim()
      .url('Image URL must be a valid URL')
      .nullable()
      .optional(),
    is_active: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.product_code !== undefined ||
      data.description !== undefined ||
      data.default_selling_price !== undefined ||
      data.image_url !== undefined ||
      data.is_active !== undefined,
    { message: 'At least one field must be provided for update' }
  )

export const updateVariantSchema = z.object({
  is_active: z.boolean(),
})

export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>
export type CreateProductInput = z.infer<typeof createProductSchema>
export type UpdateProductInput = z.infer<typeof updateProductSchema>
export type CreateSizeInput = z.infer<typeof createSizeSchema>
export type UpdateSizeInput = z.infer<typeof updateSizeSchema>
export type CreateColorInput = z.infer<typeof createColorSchema>
export type UpdateColorInput = z.infer<typeof updateColorSchema>
export type UpdateVariantInput = z.infer<typeof updateVariantSchema>
