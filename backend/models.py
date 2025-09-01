from sqlalchemy import Column, BigInteger, Text
from geoalchemy2 import Geometry
from database import engine, SessionLocal
from sqlalchemy.ext.declarative import declarative_base

Base = declarative_base()

class Charger(Base):
    __tablename__ = "chargers"

    station_id = Column(BigInteger, primary_key=True)
    name = Column(Text)
    street_address = Column(Text)
    city = Column(Text)
    state = Column(Text)
    zip = Column(BigInteger)
    charger_type = Column(Text)
    geom = Column(Geometry("POINT", srid=4326))
