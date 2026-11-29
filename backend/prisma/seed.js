"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ensureBaseSetup = ensureBaseSetup;
exports.clearDemoData = clearDemoData;
exports.seedDemoData = seedDemoData;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const prisma_1 = require("../lib/prisma");
const decimal_1 = require("../utils/decimal");
async function ensureBaseSetup() {
    await prisma_1.prisma.systemConfig.upsert({
        where: { id: 1 },
        update: {},
        create: {
            id: 1,
            companyName: 'CoCo S.R.L.',
            taxRate: (0, decimal_1.D)(18),
            currencySymbol: 'RD$',
            invoicePrefix: 'FAC',
        },
    });
    const adminPass = await bcryptjs_1.default.hash('Admin123!', 10);
    const opPass = await bcryptjs_1.default.hash('Operador123!', 10);
    const viewPass = await bcryptjs_1.default.hash('Consulta123!', 10);
    const admin = await prisma_1.prisma.user.upsert({
        where: { email: 'admin@cocosrl.do' },
        update: {},
        create: {
            name: 'Administrador CoCo',
            email: 'admin@cocosrl.do',
            passwordHash: adminPass,
            role: 'ADMIN',
            active: true,
        },
    });
    const operator = await prisma_1.prisma.user.upsert({
        where: { email: 'operador@cocosrl.do' },
        update: {},
        create: {
            name: 'Operador Ventas',
            email: 'operador@cocosrl.do',
            passwordHash: opPass,
            role: 'OPERATOR',
            active: true,
        },
    });
    await prisma_1.prisma.user.upsert({
        where: { email: 'consulta@cocosrl.do' },
        update: {},
        create: {
            name: 'Auditoría / Consulta',
            email: 'consulta@cocosrl.do',
            passwordHash: viewPass,
            role: 'VIEWER',
            active: true,
        },
    });
    const defaultCategories = [
        { name: 'Ventas al Detalle', type: 'INCOME', isSystem: true },
        { name: 'Ventas al Por Mayor', type: 'INCOME', isSystem: true },
        { name: 'Otros Ingresos', type: 'INCOME', isSystem: false },
        { name: 'Transporte', type: 'EXPENSE', isSystem: false },
        { name: 'Alquiler', type: 'EXPENSE', isSystem: false },
        { name: 'Servicios', type: 'EXPENSE', isSystem: false },
        { name: 'Nómina', type: 'EXPENSE', isSystem: false },
        { name: 'Compras de Mercancía', type: 'EXPENSE', isSystem: true },
        { name: 'Otros Gastos Operativos', type: 'EXPENSE', isSystem: false },
    ];
    for (const cat of defaultCategories) {
        await prisma_1.prisma.financialCategory.upsert({
            where: { name_type: { name: cat.name, type: cat.type } },
            update: {},
            create: cat,
        });
    }
    return { adminId: admin.id, operatorId: operator.id };
}
async function clearDemoData() {
    await prisma_1.prisma.$transaction(async (tx) => {
        await tx.financialTransaction.deleteMany({ where: { isDemo: true } });
        await tx.inventoryMovement.deleteMany({ where: { isDemo: true } });
        const demoSales = await tx.sale.findMany({
            where: { isDemo: true },
            select: { id: true },
        });
        const demoSaleIds = demoSales.map((s) => s.id);
        if (demoSaleIds.length) {
            await tx.saleItem.deleteMany({ where: { saleId: { in: demoSaleIds } } });
            await tx.sale.deleteMany({ where: { id: { in: demoSaleIds } } });
        }
        // Only delete demo products that aren't referenced by non-demo sales/movements
        const demoProducts = await tx.product.findMany({
            where: { isDemo: true },
            select: { id: true },
        });
        for (const p of demoProducts) {
            const refs = await tx.saleItem.count({ where: { productId: p.id } });
            const movRefs = await tx.inventoryMovement.count({
                where: { productId: p.id },
            });
            if (refs === 0 && movRefs === 0) {
                await tx.product.delete({ where: { id: p.id } });
            }
        }
    });
}
async function seedDemoData() {
    const { adminId, operatorId } = await ensureBaseSetup();
    await clearDemoData();
    const demoProductsSpec = [
        {
            code: 'COCO-001',
            name: '[DEMO] Coco Seco Seleccionado',
            description: 'Coco seco entero calibrado para venta al detalle y por mayor.',
            category: 'Coco',
            unit: 'Unidad',
            unitCost: 35,
            retailPrice: 65,
            wholesalePrice: 52,
            initialStock: 420,
            minStock: 100,
        },
        {
            code: 'COCO-002',
            name: '[DEMO] Coco de Agua Verde',
            description: 'Coco verde fresco listo para consumo y distribución.',
            category: 'Coco',
            unit: 'Unidad',
            unitCost: 28,
            retailPrice: 55,
            wholesalePrice: 44,
            initialStock: 85,
            minStock: 120, // Stock bajo intencional para demostrar alertas
        },
        {
            code: 'CANA-001',
            name: '[DEMO] Caña de Azúcar Fresca (Atado)',
            description: 'Caña de azúcar seleccionada en atados comerciales.',
            category: 'Caña de Azúcar',
            unit: 'Atado',
            unitCost: 95,
            retailPrice: 175,
            wholesalePrice: 145,
            initialStock: 210,
            minStock: 50,
        },
        {
            code: 'CANA-002',
            name: '[DEMO] Jugo de Caña Natural (Galón)',
            description: 'Guarapo prensado en frío sin conservantes.',
            category: 'Caña de Azúcar',
            unit: 'Galón',
            unitCost: 140,
            retailPrice: 260,
            wholesalePrice: 215,
            initialStock: 34,
            minStock: 40, // Stock bajo intencional
        },
        {
            code: 'CAFE-001',
            name: '[DEMO] Café Tostado Molido Premium',
            description: 'Café arábica de altura tostado medio, empaque 1 lb.',
            category: 'Café',
            unit: 'Libra',
            unitCost: 210,
            retailPrice: 380,
            wholesalePrice: 315,
            initialStock: 165,
            minStock: 45,
        },
        {
            code: 'CAFE-002',
            name: '[DEMO] Café Verde en Grano (Saco)',
            description: 'Café oro verde seleccionado en sacos de 50 lb para mayoristas.',
            category: 'Café',
            unit: 'Saco',
            unitCost: 6800,
            retailPrice: 9200,
            wholesalePrice: 8400,
            initialStock: 24,
            minStock: 8,
        },
    ];
    const daysAgo = (n) => {
        const d = new Date();
        d.setDate(d.getDate() - n);
        return d;
    };
    const productMap = new Map();
    for (const spec of demoProductsSpec) {
        const existing = await prisma_1.prisma.product.findUnique({ where: { code: spec.code } });
        let prod;
        if (existing) {
            prod = await prisma_1.prisma.product.update({
                where: { id: existing.id },
                data: {
                    unitCost: (0, decimal_1.round4)((0, decimal_1.D)(spec.unitCost)),
                    retailPrice: (0, decimal_1.round2)((0, decimal_1.D)(spec.retailPrice)),
                    wholesalePrice: (0, decimal_1.round2)((0, decimal_1.D)(spec.wholesalePrice)),
                    stock: (0, decimal_1.round3)((0, decimal_1.D)(spec.initialStock)),
                    minStock: (0, decimal_1.round3)((0, decimal_1.D)(spec.minStock)),
                    isDemo: true,
                },
            });
        }
        else {
            prod = await prisma_1.prisma.product.create({
                data: {
                    code: spec.code,
                    name: spec.name,
                    description: spec.description,
                    category: spec.category,
                    unit: spec.unit,
                    unitCost: (0, decimal_1.round4)((0, decimal_1.D)(spec.unitCost)),
                    retailPrice: (0, decimal_1.round2)((0, decimal_1.D)(spec.retailPrice)),
                    wholesalePrice: (0, decimal_1.round2)((0, decimal_1.D)(spec.wholesalePrice)),
                    stock: (0, decimal_1.round3)((0, decimal_1.D)(spec.initialStock)),
                    minStock: (0, decimal_1.round3)((0, decimal_1.D)(spec.minStock)),
                    status: 'ACTIVE',
                    isDemo: true,
                },
            });
        }
        await prisma_1.prisma.inventoryMovement.create({
            data: {
                productId: prod.id,
                type: 'PURCHASE',
                direction: 'IN',
                quantity: (0, decimal_1.round3)((0, decimal_1.D)(spec.initialStock)),
                previousStock: (0, decimal_1.D)(0),
                newStock: (0, decimal_1.round3)((0, decimal_1.D)(spec.initialStock)),
                unitCost: (0, decimal_1.round4)((0, decimal_1.D)(spec.unitCost)),
                totalCost: (0, decimal_1.round2)((0, decimal_1.D)(spec.initialStock).times((0, decimal_1.D)(spec.unitCost))),
                reference: `DEMO-COMP-${spec.code}`,
                notes: '[DEMO] Compra inicial de inventario ficticio',
                userId: adminId,
                isDemo: true,
                createdAt: daysAgo(18),
            },
        });
        productMap.set(spec.code, {
            id: prod.id,
            unitCost: spec.unitCost,
            retailPrice: spec.retailPrice,
            wholesalePrice: spec.wholesalePrice,
            stock: spec.initialStock,
            name: spec.name,
        });
    }
    const retailCat = await prisma_1.prisma.financialCategory.findUniqueOrThrow({
        where: { name_type: { name: 'Ventas al Detalle', type: 'INCOME' } },
    });
    const wholesaleCat = await prisma_1.prisma.financialCategory.findUniqueOrThrow({
        where: { name_type: { name: 'Ventas al Por Mayor', type: 'INCOME' } },
    });
    const demoSalesSpec = [
        {
            inv: 'FAC-D0001',
            daysAgo: 14,
            customer: '[DEMO] Supermercado La Palma',
            modality: 'WHOLESALE',
            payment: 'TRANSFER',
            items: [
                { code: 'COCO-001', qty: 120 },
                { code: 'CAFE-001', qty: 35 },
            ],
        },
        {
            inv: 'FAC-D0002',
            daysAgo: 11,
            customer: '[DEMO] Cliente Mostrador',
            modality: 'RETAIL',
            payment: 'CASH',
            items: [
                { code: 'COCO-002', qty: 18 },
                { code: 'CANA-001', qty: 10 },
            ],
        },
        {
            inv: 'FAC-D0003',
            daysAgo: 8,
            customer: '[DEMO] Distribuidora Caribe Sur',
            modality: 'WHOLESALE',
            payment: 'CREDIT',
            items: [
                { code: 'CAFE-002', qty: 6 },
                { code: 'CANA-001', qty: 45 },
            ],
        },
        {
            inv: 'FAC-D0004',
            daysAgo: 5,
            customer: '[DEMO] Cafetería El Grano',
            modality: 'WHOLESALE',
            payment: 'TRANSFER',
            items: [
                { code: 'CAFE-001', qty: 28 },
                { code: 'CANA-002', qty: 14 },
            ],
        },
        {
            inv: 'FAC-D0005',
            daysAgo: 2,
            customer: '[DEMO] Venta Detalle Ruta Norte',
            modality: 'RETAIL',
            payment: 'CARD',
            items: [
                { code: 'COCO-001', qty: 24 },
                { code: 'CAFE-001', qty: 12 },
                { code: 'CANA-002', qty: 6 },
            ],
        },
    ];
    for (const s of demoSalesSpec) {
        const lineInputs = s.items.map((it) => {
            const p = productMap.get(it.code);
            const price = s.modality === 'WHOLESALE' ? p.wholesalePrice : p.retailPrice;
            return {
                quantity: it.qty,
                unitPrice: price,
                discount: 0,
                unitCost: p.unitCost,
            };
        });
        const totals = (0, decimal_1.calcSaleTotals)(lineInputs, 0, 18);
        const saleDate = daysAgo(s.daysAgo);
        const createdSale = await prisma_1.prisma.sale.create({
            data: {
                invoiceNumber: s.inv,
                date: saleDate,
                customerName: s.customer,
                modality: s.modality,
                paymentMethod: s.payment,
                subtotal: totals.subtotal,
                discountTotal: totals.discountTotal,
                netSales: totals.netSales,
                taxRate: totals.taxRate,
                taxAmount: totals.taxAmount,
                total: totals.total,
                totalCost: totals.totalCost,
                grossMargin: totals.grossMargin,
                status: 'CONFIRMED',
                notes: '[DEMO] Operación comercial de demostración',
                userId: operatorId,
                isDemo: true,
                items: {
                    create: s.items.map((it, idx) => ({
                        productId: productMap.get(it.code).id,
                        quantity: totals.lines[idx].quantity,
                        unitPrice: totals.lines[idx].unitPrice,
                        discount: totals.lines[idx].discount,
                        lineSubtotal: totals.lines[idx].lineSubtotal,
                        lineNet: totals.lines[idx].lineNet,
                        unitCost: totals.lines[idx].unitCost,
                        lineCost: totals.lines[idx].lineCost,
                        lineGrossProfit: totals.lines[idx].lineGrossProfit,
                    })),
                },
            },
        });
        for (let i = 0; i < s.items.length; i++) {
            const it = s.items[i];
            const p = productMap.get(it.code);
            const prev = p.stock;
            const next = prev - it.qty;
            p.stock = next;
            await prisma_1.prisma.product.update({
                where: { id: p.id },
                data: { stock: (0, decimal_1.round3)((0, decimal_1.D)(next)) },
            });
            await prisma_1.prisma.inventoryMovement.create({
                data: {
                    productId: p.id,
                    type: 'SALE',
                    direction: 'OUT',
                    quantity: totals.lines[i].quantity,
                    previousStock: (0, decimal_1.round3)((0, decimal_1.D)(prev)),
                    newStock: (0, decimal_1.round3)((0, decimal_1.D)(next)),
                    unitCost: totals.lines[i].unitCost,
                    totalCost: totals.lines[i].lineCost,
                    reference: s.inv,
                    notes: `[DEMO] Salida por venta ${s.inv}`,
                    saleId: createdSale.id,
                    userId: operatorId,
                    isDemo: true,
                    createdAt: saleDate,
                },
            });
        }
        await prisma_1.prisma.financialTransaction.create({
            data: {
                date: saleDate,
                type: 'INCOME',
                categoryId: s.modality === 'WHOLESALE' ? wholesaleCat.id : retailCat.id,
                description: `[DEMO] Ingreso automático por venta ${s.inv} — ${s.customer}`,
                amount: totals.netSales,
                paymentMethod: s.payment,
                reference: s.inv,
                saleId: createdSale.id,
                isAutoGenerated: true,
                countsAsOperatingExpense: false,
                status: 'CONFIRMED',
                userId: operatorId,
                isDemo: true,
            },
        });
    }
    const demoExpensesSpec = [
        {
            cat: 'Transporte',
            desc: '[DEMO] Flete y combustible reparto zona este',
            amount: 8500,
            daysAgo: 13,
            ref: 'DEMO-TR-01',
            method: 'CASH',
        },
        {
            cat: 'Alquiler',
            desc: '[DEMO] Alquiler mensual almacén principal',
            amount: 22000,
            daysAgo: 10,
            ref: 'DEMO-ALQ-01',
            method: 'TRANSFER',
        },
        {
            cat: 'Servicios',
            desc: '[DEMO] Energía eléctrica y agua potable',
            amount: 6200,
            daysAgo: 7,
            ref: 'DEMO-SRV-01',
            method: 'TRANSFER',
        },
        {
            cat: 'Nómina',
            desc: '[DEMO] Quincena personal operativo de empaque',
            amount: 28000,
            daysAgo: 4,
            ref: 'DEMO-NOM-01',
            method: 'TRANSFER',
        },
    ];
    for (const exp of demoExpensesSpec) {
        const category = await prisma_1.prisma.financialCategory.findUniqueOrThrow({
            where: { name_type: { name: exp.cat, type: 'EXPENSE' } },
        });
        await prisma_1.prisma.financialTransaction.create({
            data: {
                date: daysAgo(exp.daysAgo),
                type: 'EXPENSE',
                categoryId: category.id,
                description: exp.desc,
                amount: (0, decimal_1.round2)((0, decimal_1.D)(exp.amount)),
                paymentMethod: exp.method,
                reference: exp.ref,
                isAutoGenerated: false,
                countsAsOperatingExpense: true,
                status: 'CONFIRMED',
                userId: adminId,
                isDemo: true,
            },
        });
    }
    return {
        products: demoProductsSpec.length,
        sales: demoSalesSpec.length,
        expenses: demoExpensesSpec.length,
    };
}
if (require.main === module) {
    seedDemoData()
        .then((res) => {
        console.log('Seed completado:', res);
        process.exit(0);
    })
        .catch((err) => {
        console.error('Error en seed:', err);
        process.exit(1);
    });
}
