from pydantic import BaseModel, Field


class GistRequest(BaseModel):
    label: str = Field(default="", max_length=200)
    texts: list[str] = Field(min_length=1, max_length=60)


class GistResult(BaseModel):
    gist: str
