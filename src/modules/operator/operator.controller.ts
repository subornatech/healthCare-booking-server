
import { NextFunction, Request, Response } from "express";
import { OperatorService } from "./operator.service";

const getAllOperators = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const result = await OperatorService.getAllOperators();

    res.status(200).json({
      success: true,
      message: "Operators retrieved successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const createOperator = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const result = await OperatorService.createOperator(req.body);

    res.status(201).json({
      success: true,
      message: "Operator created successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};


const getOperatorById = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { id } = req.params  as { id: string };
    const result = await OperatorService.getOperatorById(id);

    res.status(200).json({
      success: true,
      message: "Operators retrieved successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const OperatorController = {
  getAllOperators,
  createOperator,
  getOperatorById
};
