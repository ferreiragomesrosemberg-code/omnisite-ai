from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc
from typing import List

from app.database import get_db
from app.models import Company, Order, User
from app.schemas import OrderCreate, OrderStatusUpdate, OrderOut
from app.routers.auth import get_current_user

router = APIRouter(tags=["Pedidos Online"])

@router.post("/companies/{slug}/orders", response_model=OrderOut, status_code=status.HTTP_201_CREATED)
async def create_order(
    slug: str,
    payload: OrderCreate,
    db: AsyncSession = Depends(get_db)
):
    """Recebe e salva um novo pedido feito pelo visitante na vitrine."""
    res = await db.execute(select(Company).where(Company.slug == slug))
    company = res.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")

    new_order = Order(
        company_id=company.id,
        customer_name=payload.customer_name,
        delivery_type=payload.delivery_type,
        address=payload.address,
        payment_method=payload.payment_method,
        items_text=payload.items_text,
        total_display=payload.total_display,
        status="novo",
    )
    db.add(new_order)
    await db.commit()
    await db.refresh(new_order)
    return new_order

@router.get("/companies/{slug}/orders", response_model=List[OrderOut])
async def list_company_orders(
    slug: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Lista os pedidos mais recentes da empresa (somente Admin ou Dono daquela empresa)."""
    res = await db.execute(select(Company).where(Company.slug == slug))
    company = res.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Empresa não encontrada.")

    if current_user.role != "admin" and current_user.company_id != company.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso negado.")

    orders_res = await db.execute(
        select(Order).where(Order.company_id == company.id).order_by(desc(Order.id)).limit(50)
    )
    return orders_res.scalars().all()

@router.put("/orders/{order_id}/status", response_model=OrderOut)
async def update_order_status(
    order_id: int,
    payload: OrderStatusUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Atualiza o status do pedido (novo, em_preparo, concluido, cancelado)."""
    res = await db.execute(select(Order).where(Order.id == order_id))
    order = res.scalar_one_or_none()
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pedido não encontrado.")

    if current_user.role != "admin" and current_user.company_id != order.company_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso negado.")

    order.status = payload.status
    await db.commit()
    await db.refresh(order)
    return order
