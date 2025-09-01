from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Change this if your container name/db name differs
DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/ev_chargers"

engine = create_engine(DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
