import { NextFunction, Request, Response } from "express";
import { OperatorService } from "./operator.service";

const getAllOperators=(req:Request, res:Response, next:NextFunction)=>{
  try{
      res.status(200).json({
        success:true,
        data:OperatorService.getAllOperators(),
    
    });
  } catch (error) {
      next(error);
  }
} 

export const OperatorController={
    getAllOperators,

}