<?php

namespace App\Services;

use RuntimeException;

/** Galat saat berbicara dengan paradigma-api; getCode() = status HTTP yang layak diteruskan ke browser. */
class ParadigmaHasilException extends RuntimeException
{
}
