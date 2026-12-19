"""Database base and SQLAlchemy metadata."""
from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    """Shared declarative base for all RelayFlow ORM models."""
